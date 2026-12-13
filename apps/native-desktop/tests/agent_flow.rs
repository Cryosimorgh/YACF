use rimeforge_native::{agent::{self, Event}, provider::Config, workspace::Workspace};
use serde_json::{json, Value};
use std::sync::mpsc;
use tokio::{io::{AsyncReadExt, AsyncWriteExt}, net::{TcpListener, TcpStream}, sync::watch};

async fn request_body(stream: &mut TcpStream) -> Value {
    let mut bytes = Vec::new();
    let mut buffer = [0u8; 4096];
    let end = loop {
        if let Some(i) = bytes.windows(4).position(|w| w == b"\r\n\r\n") { break i+4; }
        let n = stream.read(&mut buffer).await.unwrap();
        assert!(n>0);
        bytes.extend_from_slice(&buffer[..n]);
        assert!(bytes.len()<1_000_000);
    };
    let headers = std::str::from_utf8(&bytes[..end]).unwrap();
    let size: usize = headers.lines().find_map(|line| {
        let (key, value)=line.split_once(':')?;
        if key.eq_ignore_ascii_case("content-length") { Some(value.trim().parse().unwrap()) } else { None }
    }).expect("content-length");
    while bytes.len()<end+size {
        let n=stream.read(&mut buffer).await.unwrap(); assert!(n>0);
        bytes.extend_from_slice(&buffer[..n]);
    }
    serde_json::from_slice(&bytes[end..end+size]).unwrap()
}
async fn reply(stream: &mut TcpStream, frames: &[Value]) {
    let mut body=String::new();
    for frame in frames { body.push_str(&format!("data: {}\r\n\r\n",frame)); }
    body.push_str("data: [DONE]\r\n\r\n");
    let header=format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",body.len());
    stream.write_all(header.as_bytes()).await.unwrap();
    // Exercise fragmented HTTP reads and UTF-8 boundaries.
    for chunk in body.as_bytes().chunks(13) { stream.write_all(chunk).await.unwrap(); }
    stream.shutdown().await.unwrap();
}
async fn exercise(approve: bool) {
    let listener=TcpListener::bind("127.0.0.1:0").await.unwrap();
    let endpoint=format!("http://{}/v1/chat/completions",listener.local_addr().unwrap());
    let server=tokio::spawn(async move {
        let (mut stream,_)=listener.accept().await.unwrap();
        let first=request_body(&mut stream).await;
        assert_eq!(first["messages"][1]["role"],"user");
        assert!(first["tools"].as_array().unwrap().iter().any(|v|v["function"]["name"]=="write_file"));
        let args=json!({"path":"hello.txt","content":"hello"}).to_string();
        reply(&mut stream,&[json!({"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-1","function":{"name":"write_file","arguments":args}}]},"finish_reason":"tool_calls"}]})]).await;
        let (mut stream,_)=listener.accept().await.unwrap();
        let second=request_body(&mut stream).await;
        let last=second["messages"].as_array().unwrap().last().unwrap();
        assert_eq!(last["tool_call_id"],"call-1");
        let result=last["content"].as_str().unwrap();
        if approve { assert!(result.starts_with("Wrote")); } else { assert!(result.contains("denied")); }
        reply(&mut stream,&[json!({"choices":[{"delta":{"content":"Complete ✓"},"finish_reason":"stop"}]})]).await;
    });
    let root=tempfile::tempdir().unwrap();
    let workspace=Workspace::new(root.path()).unwrap();
    let (tx,rx)=mpsc::channel();
    let collector=std::thread::spawn(move || {
        let mut history=Vec::new(); let mut approvals=0;
        for event in rx {
            match event {
                Event::Approval{reply,..} => { approvals+=1; reply.send(approve).unwrap(); }
                Event::Snapshot(h) => history=h,
                _=>{}
            }
        }
        (approvals,history)
    });
    let (_cancel,signal)=watch::channel(false);
    let result=tokio::time::timeout(std::time::Duration::from_secs(10),agent::run(
        Config{endpoint,model:"mock".into(),api_key:String::new()},Some(workspace),true,
        vec![],"Make hello.txt".into(),tx,signal
    )).await;
    result.unwrap().unwrap();
    server.await.unwrap();
    let (approvals,history)=collector.join().unwrap();
    assert_eq!(approvals,1);
    assert_eq!(history.last().unwrap()["content"],"Complete ✓");
    assert_eq!(root.path().join("hello.txt").exists(),approve);
    if approve { assert_eq!(std::fs::read_to_string(root.path().join("hello.txt")).unwrap(),"hello"); }
}
#[tokio::test]
async fn approved_write_and_follow_up() { exercise(true).await; }
#[tokio::test]
async fn denied_write_has_no_side_effect() { exercise(false).await; }
#[tokio::test]
async fn cancellation_before_request() {
    let (tx,_rx)=mpsc::channel();
    let (_cancel,signal)=watch::channel(true);
    let result=agent::run(Config{endpoint:"http://127.0.0.1:1".into(),model:"mock".into(),api_key:String::new()},None,false,vec![],"cancel".into(),tx,signal).await;
    assert!(result.unwrap_err().to_string().contains("Cancelled"));
}
