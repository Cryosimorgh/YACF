use anyhow::{anyhow, bail, Context, Result};
use futures_util::StreamExt;
use serde_json::{json, Value};
use std::{collections::BTreeMap, time::Duration};
use tokio::sync::watch;

#[derive(Clone)]
pub struct Config {
    pub endpoint: String,
    pub model: String,
    pub api_key: String,
}
impl Config {
    pub fn validate(&self) -> Result<()> {
        let url = reqwest::Url::parse(&self.endpoint).context("Invalid provider URL")?;
        let loopback = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
        if url.scheme() != "https" && !(url.scheme() == "http" && loopback) {
            bail!("Use HTTPS or a loopback HTTP endpoint");
        }
        if !url.username().is_empty() || url.password().is_some() || url.fragment().is_some() || url.query().is_some() {
            bail!("Provider URL must not contain credentials, a query or fragment");
        }
        if self.model.trim().is_empty() { bail!("A model is required"); }
        if self.endpoint.trim() != self.endpoint { bail!("Remove whitespace around the endpoint"); }
        Ok(())
    }
}

#[derive(Default, Debug)]
struct Call {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Default)]
struct StreamState {
    text: String,
    calls: BTreeMap<usize, Call>,
    finish: Option<String>,
    done: bool,
}
impl StreamState {
    fn consume(&mut self, data: &str, emit: &mut impl FnMut(&str)) -> Result<()> {
        if data == "[DONE]" { self.done = true; return Ok(()); }
        let value: Value = serde_json::from_str(data).context("Invalid provider SSE JSON")?;
        if value.get("error").is_some() { bail!("Provider returned a streaming error"); }
        let Some(choice) = value["choices"].as_array().and_then(|a| a.first()) else { return Ok(()); };
        if let Some(reason) = choice["finish_reason"].as_str() { self.finish = Some(reason.to_owned()); }
        let delta = &choice["delta"];
        if let Some(part) = delta["content"].as_str() {
            if self.text.len() + part.len() > 2_000_000 { bail!("Assistant output exceeds limit"); }
            self.text.push_str(part);
            emit(part);
        }
        if let Some(calls) = delta["tool_calls"].as_array() {
            for call in calls {
                let index = call["index"].as_u64().ok_or_else(|| anyhow!("Missing tool index"))? as usize;
                if index >= 32 { bail!("Too many tool calls"); }
                let entry = self.calls.entry(index).or_default();
                for (target, part) in [
                    (&mut entry.id, &call["id"]),
                    (&mut entry.name, &call["function"]["name"]),
                    (&mut entry.arguments, &call["function"]["arguments"]),
                ] {
                    if let Some(part) = part.as_str() {
                        if target.len() + part.len() > 262_144 { bail!("Tool argument exceeds limit"); }
                        target.push_str(part);
                    }
                }
            }
        }
        Ok(())
    }
    fn message(self) -> Result<Value> {
        if !self.done && self.finish.is_none() { bail!("Provider disconnected before completion"); }
        if matches!(self.finish.as_deref(), Some("length" | "content_filter")) {
            bail!("Provider stopped before completing the response");
        }
        if self.finish.is_some() && !matches!(self.finish.as_deref(), Some("stop" | "tool_calls")) {
            bail!("Unsupported provider finish reason");
        }
        if self.calls.is_empty() {
            if self.finish.as_deref() == Some("tool_calls") { bail!("Missing tool calls"); }
            return Ok(json!({"role":"assistant","content":self.text}));
        }
        if self.finish.as_deref() != Some("tool_calls") { bail!("Incomplete tool call stream"); }
        let mut ids = std::collections::HashSet::new();
        let mut calls = Vec::new();
        for call in self.calls.into_values() {
            if call.id.is_empty() || call.name.is_empty() || !ids.insert(call.id.clone()) { bail!("Invalid tool call identity"); }
            calls.push(json!({"id":call.id,"type":"function","function":{"name":call.name,"arguments":call.arguments}}));
        }
        Ok(json!({"role":"assistant","content":if self.text.is_empty(){Value::Null}else{json!(self.text)},"tool_calls":calls}))
    }
}

pub async fn complete(
    config: &Config,
    messages: &[Value],
    tools: &[Value],
    cancel: &mut watch::Receiver<bool>,
    mut emit: impl FnMut(&str),
) -> Result<Value> {
    config.validate()?;
    if *cancel.borrow() { bail!("Cancelled"); }
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(300))
        .build()?;
    let mut body = json!({"model":config.model,"messages":messages,"stream":true});
    if !tools.is_empty() { body["tools"] = json!(tools); }
    let mut request = client.post(&config.endpoint).json(&body);
    if !config.api_key.is_empty() { request = request.bearer_auth(&config.api_key); }
    let response = tokio::select! {
        biased;
        _ = cancel.changed() => bail!("Cancelled"),
        response = request.send() => response.map_err(|e| anyhow!("Provider connection failed: {}", e.without_url()))?,
    };
    if !response.status().is_success() { bail!("Provider HTTP {}", response.status()); }
    let mut stream = response.bytes_stream();
    let mut state = StreamState::default();
    let mut pending = Vec::<u8>::new();
    let mut data = Vec::<String>::new();
    let mut total = 0usize;
    loop {
        let next = tokio::select! {
            biased;
            _ = cancel.changed() => bail!("Cancelled"),
            next = stream.next() => next,
        };
        let Some(bytes) = next else { break; };
        let bytes = bytes.map_err(|e| anyhow!("Provider stream failed: {}", e.without_url()))?;
        total += bytes.len();
        if total > 16_000_000 { bail!("Provider stream exceeds limit"); }
        pending.extend_from_slice(&bytes);
        while let Some(pos) = pending.iter().position(|&b| b == b'\n') {
            let line = pending.drain(..=pos).collect::<Vec<_>>();
            let line = std::str::from_utf8(&line)?.trim_end_matches(['\r','\n']);
            if line.is_empty() {
                if !data.is_empty() {
                    state.consume(&data.join("\n"), &mut emit)?;
                    data.clear();
                }
            } else if let Some(part) = line.strip_prefix("data:") {
                data.push(part.strip_prefix(' ').unwrap_or(part).to_owned());
            }
        }
        if pending.len() > 1_000_000 { bail!("SSE line exceeds limit"); }
        if state.done { break; }
    }
    if !pending.is_empty() || !data.is_empty() { bail!("Truncated SSE event"); }
    state.message()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn joins_fragmented_tool_calls() {
        let mut state = StreamState::default();
        let mut emit = |_: &str| {};
        state.consume(r#"{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"x","function":{"name":"read_file","arguments":"{\"pa"}}]}}]}"#, &mut emit).unwrap();
        state.consume(r#"{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"th\":\"a\"}"}}]},"finish_reason":"tool_calls"}]}"#, &mut emit).unwrap();
        let msg = state.message().unwrap();
        assert_eq!(msg["tool_calls"][0]["function"]["arguments"], r#"{"path":"a"}"#);
    }
    #[test]
    fn rejects_incomplete_and_unsafe_endpoints() {
        assert!(StreamState::default().message().is_err());
        let cfg = Config {endpoint:"http://example.com/v1/chat/completions".into(),model:"m".into(),api_key:"".into()};
        assert!(cfg.validate().is_err());
    }
}
