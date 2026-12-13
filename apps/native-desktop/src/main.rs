#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use eframe::egui;
use rimeforge_native::{agent::{self, Event}, provider::Config, storage::{Session, Store}, workspace::Workspace};
use serde_json::Value;
use std::{sync::mpsc::{self, Receiver}, time::Duration};
use tokio::sync::{oneshot, watch};

fn main() -> eframe::Result<()> {
    eframe::run_native("RimeForge Native", eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default().with_inner_size([1250.0, 850.0]),
        ..Default::default()
    }, Box::new(|cc| {
        cc.egui_ctx.set_visuals(egui::Visuals::dark());
        Ok(Box::new(App::new()))
    }))
}

struct App {
    endpoint: String, model: String, key: String, workspace: String,
    prompt: String, status: String, allow_writes: bool,
    store: Option<Store>, sessions: Vec<Session>, selected: Option<i64>,
    history: Vec<Value>, streaming: String,
    events: Option<Receiver<Event>>, cancel: Option<watch::Sender<bool>>,
    approval: Option<(String, oneshot::Sender<bool>)>,
}
impl App {
    fn new() -> Self {
        let opened = dirs::data_local_dir().ok_or_else(|| anyhow::anyhow!("No local data directory"))
            .and_then(|dir| Store::open(&dir.join("RimeForgeNative").join("sessions.sqlite")));
        let (store, status) = match opened {
            Ok(store) => (Some(store), "Ready".to_owned()),
            Err(e) => (None, format!("Cannot open session storage: {e}")),
        };
        let mut app = Self {
            endpoint:"https://api.openai.com/v1/chat/completions".into(), model:"".into(),
            key:std::env::var("RIMEFORGE_API_KEY").unwrap_or_default(),
            workspace:"".into(), prompt:"".into(), status, allow_writes:false,
            store, sessions:vec![], selected:None, history:vec![], streaming:String::new(),
            events:None, cancel:None, approval:None,
        };
        app.refresh();
        app
    }
    fn refresh(&mut self) {
        if let Some(store) = &self.store {
            match store.list() { Ok(s) => self.sessions = s, Err(e) => self.status = e.to_string() }
        }
    }
    fn busy(&self) -> bool { self.events.is_some() }
    fn reset(&mut self) {
        self.selected=None; self.history.clear(); self.streaming.clear();
        self.allow_writes=false; self.status="New session".into();
    }
    fn start(&mut self, ctx: &egui::Context) -> anyhow::Result<()> {
        if self.busy() || self.prompt.trim().is_empty() { return Ok(()); }
        let cfg = Config {endpoint:self.endpoint.clone(), model:self.model.clone(), api_key:self.key.clone()};
        cfg.validate()?;
        let workspace = if self.workspace.trim().is_empty() { None } else { Some(Workspace::new(self.workspace.trim())?) };
        let canonical = workspace.as_ref().map(|w| w.root().to_string_lossy().into_owned()).unwrap_or_default();
        if let Some(id) = self.selected {
            let saved = self.sessions.iter().find(|s| s.id == id).ok_or_else(|| anyhow::anyhow!("Session unavailable"))?;
            anyhow::ensure!(saved.workspace == canonical, "Start a new session to change workspace");
        }
        let prompt = self.prompt.trim().to_owned();
        if self.selected.is_none() {
            let store = self.store.as_ref().ok_or_else(|| anyhow::anyhow!("Session storage unavailable"))?;
            let title: String = prompt.chars().take(64).collect();
            self.selected = Some(store.create(&title, &canonical)?);
            self.workspace = canonical;
            self.refresh();
        }
        let (tx, rx) = mpsc::channel();
        let (cancel, signal) = watch::channel(false);
        let history = self.history.clone();
        let allow_writes = self.allow_writes;
        let repaint = ctx.clone();
        std::thread::Builder::new().name("rimeforge-agent".into()).spawn(move || {
            let result = tokio::runtime::Builder::new_current_thread().enable_all().build()
                .map_err(anyhow::Error::from)
                .and_then(|rt| rt.block_on(agent::run(cfg, workspace, allow_writes, history, prompt, tx.clone(), signal)));
            let _ = tx.send(Event::Finished(result));
            repaint.request_repaint();
        })?;
        self.prompt.clear(); self.streaming.clear(); self.events=Some(rx); self.cancel=Some(cancel);
        self.status="Starting".into();
        Ok(())
    }
    fn poll(&mut self, ctx: &egui::Context) {
        loop {
            let event = match self.events.as_ref().map(|rx| rx.try_recv()) {
                Some(Ok(e)) => e,
                Some(Err(mpsc::TryRecvError::Disconnected)) => {
                    self.events=None; self.cancel=None; self.approval=None;
                    self.status="Agent worker disconnected".into(); break;
                }
                _ => break,
            };
            match event {
                Event::Delta(s) => self.streaming.push_str(&s),
                Event::Status(s) => self.status=s,
                Event::Approval{description,reply} => self.approval=Some((description,reply)),
                Event::Snapshot(h) => {
                    self.streaming.clear(); self.history=h;
                    if let (Some(store), Some(id)) = (&self.store,self.selected) {
                        if let Err(e) = store.save(id,&self.history) {
                            self.status=format!("Session save failed: {e}");
                            if let Some(c)=&self.cancel { let _=c.send(true); }
                        }
                    }
                }
                Event::Finished(r) => {
                    self.events=None; self.cancel=None; self.approval=None;
                    self.status=match r { Ok(()) => "Complete".into(), Err(e) => e.to_string() };
                    break;
                }
            }
        }
        if self.busy() { ctx.request_repaint_after(Duration::from_millis(40)); }
    }
}
impl Drop for App {
    fn drop(&mut self) { if let Some(c)=&self.cancel { let _=c.send(true); } }
}
impl eframe::App for App {
    fn update(&mut self, ctx: &egui::Context, _: &mut eframe::Frame) {
        self.poll(ctx);
        let busy = self.busy();
        egui::TopBottomPanel::top("settings").show(ctx, |ui| {
            ui.heading("RimeForge Native");
            ui.add_enabled_ui(!busy, |ui| {
                egui::Grid::new("config").num_columns(2).show(ui, |ui| {
                    ui.label("Endpoint"); ui.add(egui::TextEdit::singleline(&mut self.endpoint).desired_width(560.0)); ui.end_row();
                    ui.label("Model"); ui.text_edit_singleline(&mut self.model); ui.end_row();
                    ui.label("API key (not saved)"); ui.add(egui::TextEdit::singleline(&mut self.key).password(true)); ui.end_row();
                    ui.label("Workspace folder"); ui.add_enabled(self.selected.is_none(), egui::TextEdit::singleline(&mut self.workspace).desired_width(560.0)); ui.end_row();
                });
                ui.checkbox(&mut self.allow_writes,"Act mode — require approval for every write");
                ui.label("Selected workspace files may be sent to the configured model provider. Choose a trusted endpoint.");
            });
            ui.label(&self.status);
        });
        egui::SidePanel::left("history").resizable(true).default_width(220.0).show(ctx, |ui| {
            ui.heading("Sessions");
            if ui.add_enabled(!busy,egui::Button::new("New session")).clicked() { self.reset(); }
            let mut pick=None;
            for s in &self.sessions {
                if ui.add_enabled(!busy,egui::Button::new(s.title.as_str()).selected(self.selected==Some(s.id))).clicked() { pick=Some(s.id); }
            }
            if let Some(id)=pick {
                if let Some(store)=&self.store {
                    match store.load(id) {
                        Ok(h) => {
                            self.history=h; self.selected=Some(id);
                            self.workspace=self.sessions.iter().find(|s|s.id==id).map(|s|s.workspace.clone()).unwrap_or_default();
                            self.allow_writes=false; self.streaming.clear(); self.status="Session loaded".into();
                        }
                        Err(e) => self.status=e.to_string(),
                    }
                }
            }
        });
        egui::TopBottomPanel::bottom("composer").show(ctx, |ui| {
            ui.add(egui::TextEdit::multiline(&mut self.prompt).desired_rows(4).desired_width(f32::INFINITY).hint_text("Describe the task"));
            ui.horizontal(|ui| {
                if ui.add_enabled(!busy,egui::Button::new("Send")).clicked() {
                    if let Err(e)=self.start(ctx) { self.status=e.to_string(); }
                }
                if ui.add_enabled(busy,egui::Button::new("Cancel")).clicked() {
                    if let Some(c)=&self.cancel { let _=c.send(true); }
                    self.approval=None;
                }
            });
        });
        egui::CentralPanel::default().show(ctx, |ui| {
            egui::ScrollArea::vertical().stick_to_bottom(true).show(ui, |ui| {
                for message in &self.history {
                    let role=message["role"].as_str().unwrap_or("message");
                    if role=="tool" {
                        ui.collapsing("Tool result", |ui| { ui.monospace(message["content"].as_str().unwrap_or("")); });
                    } else {
                        ui.strong(role);
                        if let Some(text)=message["content"].as_str() { ui.label(text); }
                        if let Some(calls)=message["tool_calls"].as_array() {
                            for call in calls { ui.label(format!("Tool call: {}",call["function"]["name"].as_str().unwrap_or(""))); }
                        }
                    }
                    ui.separator();
                }
                if !self.streaming.is_empty() { ui.strong("assistant"); ui.label(&self.streaming); }
            });
        });
        let mut decision=None;
        if let Some((description,_))=&self.approval {
            egui::Window::new("Approve file replacement?").collapsible(false).resizable(true).show(ctx, |ui| {
                egui::ScrollArea::vertical().max_height(400.0).show(ui,|ui|{ ui.monospace(description); });
                ui.horizontal(|ui| {
                    if ui.button("Approve this write").clicked() { decision=Some(true); }
                    if ui.button("Deny").clicked() { decision=Some(false); }
                });
            });
        }
        if let Some(answer)=decision { if let Some((_,reply))=self.approval.take() { let _=reply.send(answer); } }
    }
}
