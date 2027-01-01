"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {tidy, compact, groupOf, replaceGroups} = require("./directory.cjs");
function csv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && ch === ",") { row.push(field); field = ""; }
    else if (!quoted && (ch === "\n" || ch === "\r")) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (quoted) throw Error("CSV 파일에서 닫히지 않은 따옴표를 확인해 주세요.");
  row.push(field); rows.push(row);
  return rows;
}
function readFile(filename) {
  if (/\.csv$/i.test(filename)) {
    const bytes = fs.readFileSync(filename);
    let decoded;
    try { decoded = new TextDecoder("utf-8",{fatal:true}).decode(bytes); }
    catch { decoded = new TextDecoder("euc-kr").decode(bytes); }
    return [{name:path.basename(filename,path.extname(filename)), rows:csv(decoded)}];
  }
  if (!/\.xlsx$/i.test(filename)) throw Error("Excel(.xlsx) 또는 CSV 파일이 필요합니다.");
  const text = execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-File",path.join(__dirname,"read-xlsx.ps1"),"-Path",path.resolve(filename)],{encoding:"utf8",maxBuffer:64*1024*1024,windowsHide:true});
  return JSON.parse(text);
}
function confirmedValue(raw) {
  const v=compact(raw);
  if (["","0","n","no","false","x","미확정","미체크","아니오","☐"].includes(v)) return false;
  if (["1","y","yes","true","o","확정","체크","예","✓","✔","☑"].includes(v)) return true;
  throw Error("체크리스트 열에는 O/X 또는 TRUE/FALSE를 입력하세요.");
}
function sources(sheets, extra, fallback) {
  const rows=[], checks=[];
  function collect(sheet, separate) {
    const filled=sheet.rows.filter(row=>row.some(v=>tidy(v)));
    if (!filled.length) return;
    const header=filled.shift().map(compact);
    if (!separate && ["지구","남","여","가중치"].every(key=>header.includes(key))) {
      for (const row of filled) {
        const columns=["지구","남","여"].filter(key=>tidy(row[header.indexOf(key)]));
        if (columns.length!==1) throw Error("한 행에는 한 학생을 입력하세요.");
        const column=columns[0], confirmed=column==="지구";
        const value=tidy(row[header.indexOf("가중치")]);
        if (!confirmed && !/^[1-5]$/.test(value)) throw Error("미확정 학생의 가중치는 1~5여야 합니다.");
        rows.push({name:tidy(row[header.indexOf(column)]),group:column==="여"?"XX염색체":"XY염색체",confirmed,probability:confirmed?100:Number(value),scale:"weight"});
      }
      return;
    }
    const col=(...aliases)=>header.findIndex(h=>aliases.includes(h));
    const nameAt=col("이름","성명","학생이름","name"), groupAt=col("그룹","반","group","class");
    const genderAt=col("성별","gender"), weightAt=col("가중치","지구반확률","확률","weight","probability");
    const checkAt=col("지구반체크리스트","체크리스트","확정","지구반확정","confirmed");
    const isCheck=separate || ["지구반체크리스트","체크리스트","checklist"].includes(compact(sheet.name));
    if (nameAt<0 || (!isCheck && weightAt<0)) throw Error(sheet.name+" 시트의 이름·가중치 열을 확인하세요.");
    for (const row of filled) {
      const name=tidy(row[nameAt]), label=tidy(row[groupAt]);
      if (!name || name.length>80) throw Error(sheet.name+" 시트의 이름을 확인하세요.");
      const female=groupOf(row[genderAt])==="여학생";
      const group=female?"여학생":label?groupOf(label):groupOf(sheet.name)||fallback;
      if ((!group && !isCheck) || (label && !group)) throw Error(sheet.name+" 시트의 그룹을 확인하세요.");
      if (isCheck) {checks.push({name,group});continue;}
      const confirmed=confirmedValue(row[checkAt]);
      const value=tidy(row[weightAt]).replace(/%$/,"").trim();
      const probability=value?Number(value):NaN;
      rows.push({name,group,confirmed,probability});
    }
  }
  for (const sheet of sheets) collect(sheet,false);
  for (const sheet of extra) collect(sheet,true);
  if (!rows.length) throw Error("가져올 학생이 없습니다.");
  const byName=new Map();
  for (const row of rows) {
    if (!byName.has(row.name)) byName.set(row.name,[]);
    byName.get(row.name).push(row);
  }
  for (const check of checks) {
    const matching=(byName.get(check.name)||[]).filter(row=>!check.group || row.group===check.group);
    if (matching.length!==1) throw Error("체크리스트와 명단이 일치하지 않거나 동명이인이 있습니다. 이름과 그룹을 확인하세요.");
    matching[0].confirmed=true;
  }
  for (const row of rows) {
    if (row.confirmed) row.probability=100;
    if (!Number.isFinite(row.probability)||row.probability<0||row.probability>100) throw Error("미확정 학생의 가중치는 0~100 숫자 또는 백분율이어야 합니다.");
  }
  return rows;
}
if (require.main===module) {
  try {
    const {values,positionals}=require("node:util").parseArgs({allowPositionals:true,options:{group:{type:"string"},checklist:{type:"string"}}});
    if (positionals.length!==1) throw Error('사용법: node sheet.js 명단.xlsx [--group "남자 지구반"] [--checklist 체크리스트.csv]');
    const fallback=groupOf(values.group);
    if (values.group && !fallback) throw Error("그룹 이름을 확인하세요.");
    const rows=sources(readFile(positionals[0]),values.checklist?readFile(values.checklist):[],fallback);
    replaceGroups(rows);
    console.log("명단 반영 완료 · "+rows.length+"명");
  } catch (error) { console.error(error.message); process.exitCode=1; }
}
module.exports={readFile,sources};
