// Modified by RimeForge contributors. See repository MODIFIED_FILES.md.
export type Files = Record<string, string>
export type Behavior = { name: string; code: string; expected: unknown; smoke?: boolean }
export type Fixture = { id: string; category: string; draft: string; requirements: string[]; files: Files; tests: Behavior[] }
const test = (name: string, code: string, expected: unknown, smoke = false): Behavior => ({ name, code, expected, smoke })
// Each project is intentionally incomplete or buggy, with a stable public API and
// independent hidden tests. No implementation or expected test data is sent to the model.
export const FIXTURES: Fixture[] = [
	{
		id: "delivery-journal",
		category: "Cross-module reliability / retry and idempotency",
		draft: "fix delivery module. we have duplicates and lost jobs on 429 + worker crash. make enqueue idempotent including after completion, FIFO among due jobs (delayed retry mustn't block others), capacity includes queued and in-flight, no eviction. retry 429/502/503/504 only, 2 retries after initial, backoff 100/200ms, recover crash by putting in-flight back w/o consuming another attempt. snapshot/restore must preserve all incl completed IDs, no shared mutable arrays. keep API and existing terminal result format. explicit time, no timers or dependencies.",
		requirements: [
			"Idempotent enqueue including terminal IDs",
			"Capacity counts waiting and active jobs; no eviction",
			"FIFO among due jobs and skip delayed jobs",
			"Retry only specified codes with 100/200ms backoff, at most two retries",
			"Crash requeue preserves attempt count",
			"Snapshot and restoration do not alias mutable state",
			"Preserve public API, terminal result format and explicit time",
		],
		files: {
			"src/policy.js": "export function retryDelay(status,attempt){return status>=400 ? 100*attempt : null;}\n",
			"src/journal.js":
				"export function empty(){return {waiting:[],active:null,done:[]};}\nexport function clone(s){return {...s};}\n",
			"src/worker.js": `import {retryDelay} from "./policy.js"; import {empty,clone} from "./journal.js";
 export class Worker {
 constructor(capacity,snapshot){this.capacity=capacity;this.s=snapshot||empty();}
 enqueue(id){if(this.s.waiting.length>=this.capacity)return false;this.s.waiting.push({id,attempt:0,due:0});return true;}
 take(now){if(this.s.active||!this.s.waiting.length||this.s.waiting[0].due>now)return null; const job=this.s.waiting.shift();job.attempt++;this.s.active=job;return job.id;}
 finish(status,now){const j=this.s.active;if(!j)return null;this.s.active=null;const delay=retryDelay(status,j.attempt);if(delay!==null){j.due=now+delay;this.s.waiting.unshift(j);return {id:j.id,state:"retry"};}this.s.done.push(j.id);return {id:j.id,state:status<400?"ok":"failed"};}
 recover(){this.s.active=null;}
 snapshot(){return clone(this.s);}
 }`,
		},
		tests: [
			test(
				"Existing success lifecycle",
				`import {Worker} from "./src/worker.js";const w=new Worker(2);globalThis.result=[w.enqueue("a"),w.take(0),w.finish(200,0),w.take(0)];`,
				[true, "a", { id: "a", state: "ok" }, null],
				true,
			),
			test(
				"Capacity counts active; rejection doesn't evict",
				`import {Worker} from "./src/worker.js";const w=new Worker(2);w.enqueue("p");w.enqueue("q");w.take(0);const r=w.enqueue("r");w.finish(200,0);globalThis.result=[r,w.take(0)];`,
				[false, "q"],
			),
			test(
				"Duplicates through completion and restore",
				`import {Worker} from "./src/worker.js";const w=new Worker(4);w.enqueue("x");const a=w.enqueue("x");w.take(0);const b=w.enqueue("x");w.finish(200,0);const z=new Worker(4,w.snapshot());globalThis.result=[a,b,z.enqueue("x"),z.take(0)];`,
				[false, false, false, null],
			),
			test(
				"Delayed retry does not block ready work",
				`import {Worker} from "./src/worker.js";const w=new Worker(3);w.enqueue("x");w.enqueue("y");w.take(0);const a=w.finish(429,0);const b=w.take(1);w.finish(200,1);globalThis.result=[a,b,w.take(99),w.take(100)];`,
				[{ id: "x", state: "retry" }, "y", null, "x"],
			),
			test(
				"Retry exhaustion and permanent rejection",
				`import {Worker} from "./src/worker.js";const w=new Worker(2);w.enqueue("x");w.take(0);w.finish(503,0);w.take(100);w.finish(502,100);const a=w.take(299);w.take(300);const b=w.finish(504,300);w.enqueue("y");w.take(301);globalThis.result=[a,b,w.finish(401,301)];`,
				[null, { id: "x", state: "failed" }, { id: "y", state: "failed" }],
			),
			test(
				"Recovery preserves attempt count across restart",
				`import {Worker} from "./src/worker.js";let a=new Worker(2);a.enqueue("x");a.take(0);a.finish(429,0);a.take(100);let b=new Worker(2,a.snapshot());b.recover();let t=b.take(101);b.finish(503,101);globalThis.result=[t,b.take(300),b.take(301),b.finish(503,301)];`,
				["x", null, "x", { id: "x", state: "failed" }],
			),
			test(
				"Snapshot mutation cannot corrupt either worker",
				`import {Worker} from "./src/worker.js";const a=new Worker(3);a.enqueue("real");const s=a.snapshot();const b=new Worker(3,s);s.waiting[0].id="bad";s.waiting.push({id:"fake",attempt:0,due:0});globalThis.result=[a.take(0),b.take(0)];`,
				["real", "real"],
			),
		],
	},
	{
		id: "inventory-saga",
		category: "Atomic state changes / business logic",
		draft: "stock reservation is broken under duplicate order requests and partial failures. patch the actual code. reserve all sku lines atomically, aggregate duplicate sku lines before checking, no negative or fractional qty, unknown sku rejected, same order id identical normalized basket returns true without consuming twice, different basket with same id reject. cancel releases once, confirm consumes permanently (cancel after confirm false). rejected attempts mustn't poison id. response API bool, inventory available returns counts, no external deps. don't change caller interfaces.",
		requirements: [
			"Atomic all-or-nothing reservations",
			"Normalize repeated SKU lines; positive integer qty and known SKU",
			"Idempotent same basket with order-independent comparison",
			"Conflicting reuse rejected; failed attempt can retry",
			"Cancel restores once; confirmation irreversible",
			"No mutation of input or public API changes",
		],
		files: {
			"src/stock.js": `export class Stock {constructor(initial){this.counts={...initial}} available(sku){return this.counts[sku]??0} debit(sku,n){if(this.available(sku)<n)return false;this.counts[sku]-=n;return true} credit(sku,n){this.counts[sku]=this.available(sku)+n}}`,
			"src/basket.js": `export function normalize(lines){return lines.map(l=>l)}`,
			"src/orders.js": `import {Stock} from "./stock.js";import {normalize} from "./basket.js";
 export class Orders{constructor(initial){this.stock=new Stock(initial);this.orders=new Map()}
 available(sku){return this.stock.available(sku)}
 reserve(id,lines){for(const l of normalize(lines)){if(!this.stock.debit(l.sku,l.qty))return false}this.orders.set(id,lines);return true}
 cancel(id){const lines=this.orders.get(id);if(!lines)return false;for(const l of lines)this.stock.credit(l.sku,l.qty);return true}
 confirm(id){return this.orders.has(id)}
 }`,
		},
		tests: [
			test(
				"Existing reserve and available API",
				`import {Orders} from "./src/orders.js";const o=new Orders({a:5});globalThis.result=[o.reserve("one",[{sku:"a",qty:2}]),o.available("a")];`,
				[true, 3],
				true,
			),
			test(
				"Rollback after later SKU fails",
				`import {Orders} from "./src/orders.js";const o=new Orders({a:8,b:1});globalThis.result=[o.reserve("x",[{sku:"a",qty:3},{sku:"b",qty:2}]),o.available("a"),o.available("b"),o.reserve("x",[{sku:"a",qty:1}])];`,
				[false, 8, 1, true],
			),
			test(
				"Duplicate SKU aggregate beyond stock",
				`import {Orders} from "./src/orders.js";const o=new Orders({a:5});globalThis.result=[o.reserve("x",[{sku:"a",qty:3},{sku:"a",qty:3}]),o.available("a")];`,
				[false, 5],
			),
			test(
				"Validation and unknown SKU",
				`import {Orders} from "./src/orders.js";const o=new Orders({a:8});globalThis.result=[o.reserve("n",[{sku:"a",qty:-1}]),o.reserve("f",[{sku:"a",qty:1.5}]),o.reserve("z",[{sku:"a",qty:0}]),o.reserve("u",[{sku:"unknown",qty:1}]),o.available("a")];`,
				[false, false, false, false, 8],
			),
			test(
				"Normalized idempotence and conflict",
				`import {Orders} from "./src/orders.js";const o=new Orders({a:9,b:4});const l=[{sku:"b",qty:1},{sku:"a",qty:1},{sku:"a",qty:1}];globalThis.result=[o.reserve("x",l),o.reserve("x",[{sku:"a",qty:2},{sku:"b",qty:1}]),o.reserve("x",[{sku:"a",qty:3}]),o.available("a"),o.available("b")];`,
				[true, true, false, 7, 3],
			),
			test(
				"Cancel is one-time, confirm final",
				`import {Orders} from "./src/orders.js";const o=new Orders({a:5});o.reserve("x",[{sku:"a",qty:2}]);const a=[o.cancel("x"),o.cancel("x"),o.confirm("x"),o.available("a")];o.reserve("y",[{sku:"a",qty:3}]);globalThis.result=[...a,o.confirm("y"),o.cancel("y"),o.available("a")];`,
				[true, false, false, 5, true, false, 2],
			),
			test(
				"Caller mutation after reservation",
				`import {Orders} from "./src/orders.js";const o=new Orders({a:5});const lines=[{sku:"a",qty:2}];o.reserve("x",lines);lines[0].qty=100;o.cancel("x");globalThis.result=o.available("a");`,
				5,
			),
		],
	},
	{
		id: "event-replay",
		category: "Out-of-order reconciliation / restart",
		draft: "fix stream projection. events per device seq starts 1, sometimes arrive out of order, dup or retransmit. buffer gaps per device then drain in order, first accepted payload wins on same seq even buffered. reject invalid id or non-positive integer seq / nonfinite delta; report 'duplicate' for prior or pending event, 'buffered' for gaps and 'applied' if immediate. totals per device independent, pending and seq survive snapshot restore, no aliasing. no cross-device ordering, don't mutate caller payload. API same esp total and receive. old events must never replay after restart.",
		requirements: [
			"Validate device ID, sequence and finite delta",
			"Per-device in-order application with gap buffering",
			"First received duplicate wins",
			"Return exact status values",
			"Persist pending, sequence and totals through detached snapshot",
			"Devices independent; no caller mutation",
		],
		files: {
			"src/state.js": `export function initial(){return {devices:{}}}export function copy(s){return {...s}}`,
			"src/validate.js": `export function valid(e){return !!e.id&&!!e.seq}`,
			"src/projector.js": `import {initial,copy} from "./state.js";import {valid} from "./validate.js";
 export class Projector{constructor(snapshot){this.state=snapshot||initial()}
 total(id){return this.state.devices[id]?.total||0}
 receive(e){if(!valid(e))return "invalid";const d=this.state.devices[e.id]??(this.state.devices[e.id]={seq:0,total:0});if(e.seq<=d.seq)return "duplicate";d.seq=e.seq;d.total+=e.delta;return "applied"}
 snapshot(){return copy(this.state)}
 }`,
		},
		tests: [
			test(
				"Ordered updates still work",
				`import {Projector} from "./src/projector.js";const p=new Projector();globalThis.result=[p.receive({id:"a",seq:1,delta:3}),p.receive({id:"a",seq:2,delta:-1}),p.total("a")];`,
				["applied", "applied", 2],
				true,
			),
			test(
				"Gap and drain",
				`import {Projector} from "./src/projector.js";const p=new Projector();const a=p.receive({id:"r",seq:3,delta:9});const x=p.total("r");const b=p.receive({id:"r",seq:1,delta:2});const y=p.total("r");p.receive({id:"r",seq:2,delta:4});globalThis.result=[a,x,b,y,p.total("r")];`,
				["buffered", 0, "applied", 2, 15],
			),
			test(
				"First buffered payload wins",
				`import {Projector} from "./src/projector.js";const p=new Projector();p.receive({id:"x",seq:2,delta:8});const a=p.receive({id:"x",seq:2,delta:99});p.receive({id:"x",seq:1,delta:2});globalThis.result=[a,p.receive({id:"x",seq:1,delta:10}),p.total("x")];`,
				["duplicate", "duplicate", 10],
			),
			test(
				"Devices independent",
				`import {Projector} from "./src/projector.js";const p=new Projector();p.receive({id:"a",seq:4,delta:100});p.receive({id:"b",seq:1,delta:3});globalThis.result=[p.total("a"),p.total("b"),p.receive({id:"b",seq:2,delta:4}),p.total("b")];`,
				[0, 3, "applied", 7],
			),
			test(
				"Detached pending replay after restart",
				`import {Projector} from "./src/projector.js";const a=new Projector();let e={id:"x",seq:2,delta:7};a.receive(e);e.delta=999;const b=new Projector(a.snapshot());b.receive({id:"x",seq:1,delta:3});globalThis.result=[a.total("x"),b.total("x"),b.receive({id:"x",seq:2,delta:4}),b.total("x")];`,
				[0, 10, "duplicate", 10],
			),
			test(
				"Invalid events have no effect",
				`import {Projector} from "./src/projector.js";const p=new Projector();globalThis.result=[p.receive({id:"x",seq:1.5,delta:1}),p.receive({id:"x",seq:0,delta:4}),p.receive({id:"x",seq:1,delta:Infinity}),p.receive({id:"",seq:1,delta:1}),p.receive({id:"x",seq:1,delta:2}),p.total("x")];`,
				["invalid", "invalid", "invalid", "invalid", "applied", 2],
			),
			test(
				"Dictionary keys cannot shadow prototype",
				`import {Projector} from "./src/projector.js";const p=new Projector();globalThis.result=[p.receive({id:"constructor",seq:1,delta:2}),p.total("constructor"),p.total("absent")];`,
				["applied", 2, 0],
			),
		],
	},
	{
		id: "session-config",
		category: "Hierarchical configuration / refactoring",
		draft: "config merging causing stuff to vanish on partial patch and profiles bleeding into one another. implement defaults -> profile -> task precedence, recursively merge plain nested objects, array replaces whole array, null explicitly overrides, undefined/no key means retain lower. reject prototype-sensitive keys anywhere, don't mutate either inputs or outputs across calls. empty task leaves profile intact. Local settings store should keep profile/task independent, clear task returns defaults+profile, keep constructor, setters and get() API. no dependencies.",
		requirements: [
			"Recursive precedence defaults then profile then task",
			"Arrays replace; null is explicit; undefined retains",
			"Reject dangerous keys at all levels",
			"Detached inputs/outputs and no cross-instance mutation",
			"Clear task restores defaults+profile",
			"Preserve API",
		],
		files: {
			"src/merge.js": `export function merge(a,b){return {...a,...b}}`,
			"src/defaults.js": `export const defaults={network:{timeout:1000,retries:2},ui:{theme:"dark",tabs:["chat"]},tools:{edit:true,read:true}};`,
			"src/settings.js": `import {merge} from "./merge.js";import {defaults} from "./defaults.js";export class Settings{constructor(){this.profile={};this.task={}}
 setProfile(p){this.profile=p}setTask(t){this.task=t}clearTask(){this.task={}}get(){return merge(merge(defaults,this.profile),this.task)}}`,
		},
		tests: [
			test(
				"Simple precedence",
				`import {Settings} from "./src/settings.js";const s=new Settings();s.setProfile({flag:true});s.setTask({flag:false});globalThis.result=s.get().flag;`,
				false,
				true,
			),
			test(
				"Deep merge across 3 levels",
				`import {Settings} from "./src/settings.js";const s=new Settings();s.setProfile({network:{timeout:800}});s.setTask({network:{retries:0}});globalThis.result=s.get().network;`,
				{ timeout: 800, retries: 0 },
			),
			test(
				"Null and array replace",
				`import {Settings} from "./src/settings.js";const s=new Settings();s.setProfile({ui:{tabs:["a","b"],theme:"light"}});s.setTask({ui:{tabs:[],theme:null}});globalThis.result=s.get().ui;`,
				{ tabs: [], theme: null },
			),
			test(
				"Undefined retains lower precedence",
				`import {Settings} from "./src/settings.js";const s=new Settings();s.setProfile({network:{timeout:0}});s.setTask({network:{timeout:undefined,retries:undefined}});globalThis.result=s.get().network;`,
				{ timeout: 0, retries: 2 },
			),
			test(
				"Cross-instance isolation and detached setter",
				`import {Settings} from "./src/settings.js";const a=new Settings();const b=new Settings();const p={network:{timeout:9}};a.setProfile(p);p.network.timeout=123;a.get().network.timeout=77;globalThis.result=[a.get().network.timeout,b.get().network.timeout];`,
				[9, 1000],
			),
			test(
				"Clear task only",
				`import {Settings} from "./src/settings.js";const s=new Settings();s.setProfile({tools:{edit:false}});s.setTask({tools:{read:false}});s.clearTask();globalThis.result=s.get().tools;`,
				{ edit: false, read: true },
			),
			test(
				"Reject nested unsafe keys without prototype mutation",
				`import {Settings} from "./src/settings.js";const s=new Settings();let rejected=false;try{s.setProfile(JSON.parse('{"ui":{"__proto__":{"bad":true}}}'));s.get();}catch(e){rejected=true}globalThis.result=[rejected,({}).bad===undefined];`,
				[true, true],
			),
		],
	},

	// Reduced from the v5.0.178 parser/repair regression fixed in 171c827.
	{
		id: "rimeforge-repair",
		category: "Historical RimeForge regression",
		draft: "our benchmark loses valid patches when the repair comes back empty. Fix choose(first,repair,allowed). Prefer a valid repair, otherwise retain a valid first patch, otherwise return null. Accept a single strict JSON files object or one fenced json block surrounded by notes. Reject ambiguous multiple blocks, malformed JSON, empty files maps, extra top-level fields, and any file outside the exact allowed list or non-string content. Treat code as data only. Return the files map, never merge attempts.",
		requirements: [
			"Accept strict and single fenced patch",
			"Reject ambiguous or incomplete output",
			"Validate entire files map and allowed paths",
			"Prefer valid repair, retain valid first on failure",
			"Never execute code",
		],
		files: {
			"src/select.js":
				"export function choose(first,repair,allowed){try{return JSON.parse(repair||first).files}catch{return null}}",
		},
		tests: [
			test(
				"Simple patch",
				`import {choose} from "./src/select.js";globalThis.result=choose('{"files":{"a":"ok"}}',"",["a"])`,
				{ a: "ok" },
				true,
			),
			...(
				[
					[
						"Fenced original with empty repair",
						"notes\n~~~json\n" + JSON.stringify({ files: { a: "ok" } }) + "\n~~~\nend",
						"",
						{ a: "ok" },
					],
					["Truncated repair", JSON.stringify({ files: { a: "old" } }), '{"files":', { a: "old" }],
					[
						"Prefer replacement without merging",
						JSON.stringify({ files: { a: "old" } }),
						JSON.stringify({ files: { b: "new" } }),
						{ b: "new" },
					],
					["Reject disallowed edit", JSON.stringify({ files: { a: "ok", "../escape": "bad" } }), "", null],
					["Reject extra keys", JSON.stringify({ files: { a: "ok" }, run: true }), "", null],
					["Reject empty map", JSON.stringify({ files: {} }), "", null],
					["Reject non-string", JSON.stringify({ files: { a: 1 } }), "", null],
					["Reject multiple blocks", '~~~json\n{"files":{"a":"1"}}\n~~~\n~~~json\n{"files":{"a":"2"}}\n~~~', "", null],
				] as const
			).map(([name, first, repair, expected]) =>
				test(
					name,
					'import {choose} from "./src/select.js";globalThis.result=choose(' +
						JSON.stringify(first.replaceAll("~~~", String.fromCharCode(96).repeat(3))) +
						"," +
						JSON.stringify(repair) +
						',["a","b"])',
					expected,
				),
			),
		],
	},
]
