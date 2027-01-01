"use strict";
if (location.protocol === "file:") location.replace("http://127.0.0.1:4173/");
const el = id => document.getElementById(id);
const hosted = location.hostname === "shwan595959.github.io";
const lookupUrl = "https://dqoohpvxhhqihzygeluk.supabase.co/functions/v1/lookup";
const make = (tag, text, className) => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
};
function drawSky() {
  const canvas = el("stars"), ctx = canvas.getContext("2d");
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1,2);
  canvas.width = w*dpr; canvas.height = h*dpr;
  ctx.scale(dpr,dpr);
  let seed = 31;
  const random = () => (seed = (seed*16807)%2147483647)/2147483647;
  const count = Math.min(440,Math.round(w*h/3400));
  for (let i=0; i<count; i++) {
    const x=random()*w, y=random()*h, radius=.3+random()**3*1.2;
    ctx.fillStyle="rgba(218,215,244,"+(.25+random()*.6)+")";
    ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);ctx.fill();
    if (radius>1.35) {ctx.fillRect(x-.4,y-3.3,.8,6.6);ctx.fillRect(x-2.7,y-.4,5.4,.8);}
  }
}
drawSky();
window.addEventListener("resize",drawSky);
let demo = false;
async function getMode() {
  const response = await fetch(hosted ? lookupUrl : "/api/mode");
  if (!response.ok) throw Error();
  demo = (await response.json()).demo;
  el("mode").textContent = demo ? "Example Mode" : "Data Loaded";
  el("mode").hidden = false;
  el("example").hidden = !demo;
}
const levels={high:"높음",medium:"보통",low:"낮음"};
function namesTable(title, candidates) {
  const section=make("section","");
  section.append(make("h3",title));
  const table=make("table","","roster");
  table.setAttribute("aria-label",title);
  const body=table.createTBody();
  for(const person of candidates) {
    const cell=body.insertRow().insertCell();
    const dot=make("span","","signal "+person.level);
    dot.title="상대 가능성 "+levels[person.level];
    dot.append(make("span",dot.title,"sr"));
    cell.append(dot,document.createTextNode(person.name));
  }
  if(!body.rows.length) body.insertRow().insertCell().textContent="존재하지 않음";
  section.append(table);
  return section;
}
function display(data) {
  const {student,basic,earth}=data, details=el("details");
  el("result-title").textContent=student.name+", 당신의 룸메이트는..";
  el("group").textContent=data.group;
  const legend=make("p","상대적 가능성　","context");
  for(const [key,label] of Object.entries(levels)) legend.append(make("span","","signal "+key),document.createTextNode(label+"　"));
  details.replaceChildren(legend);
  if(!student.confirmed) details.append(namesTable("나의 룸메이트는..",basic));
  details.append(namesTable(student.confirmed?"나의 룸메이트는..":"만약 지구팸이라면?",earth));
  el("result").hidden=false;
  document.body.classList.add("has-result");
}
async function search(event) {
  event.preventDefault();
  const name=el("name").value.trim();
  if (!name || el("submit").disabled) return;
  el("submit").disabled=true; el("example").disabled=true;
  el("result").hidden=true; el("notice").textContent="Loading";
  try {
    const headers={"Content-Type":"application/json"};
    const response=await fetch(hosted ? lookupUrl : "/api/lookup",{method:"POST",headers,body:JSON.stringify({name})});
    const data=await response.json();
    if (data.student && response.ok) {display(data);el("notice").textContent="Data Loaded";}
    else {el("notice").textContent=data.message || "Retry!";document.body.classList.remove("has-result");}
  } catch {el("notice").textContent="Server Disconnected";document.body.classList.remove("has-result");}
  finally {el("submit").disabled=false;el("example").disabled=false;}
}
el("search").addEventListener("submit",search);
el("example").onclick=()=>{el("name").value="김수환";el("search").requestSubmit();};
if (location.protocol !== "file:") getMode().catch(()=>{el("notice").textContent="Server Disconnected";});
