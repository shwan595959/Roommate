"use strict";
const { DatabaseSync } = require("node:sqlite");
const { existsSync, mkdirSync } = require("node:fs");
const path = require("node:path");
const folder = path.join(__dirname, "private");
const filename = path.join(folder, "indicus.sqlite");
const collator = new Intl.Collator("ko", { usage: "sort" });
const groups = ["남자 생명반", "남자 지구반", "여학생"];
const tidy = value => String(value ?? "").trim().normalize("NFC");
const compact = value => tidy(value).replace(/[\s_·()\-]/g, "").toLowerCase();
function groupOf(value) {
  const v = compact(value);
  if (["생명","생명반","남자생명반","남학생생명반","생명반남학생"].includes(v)) return groups[0];
  if (["지구","지구반","남자지구반","남학생지구반","지구반남학생"].includes(v)) return groups[1];
  if (["여","여자","여학생","여자반","여학생통합","여학생통합반"].includes(v)) return groups[2];
  return null;
}
function initialize(db) {
  db.exec("CREATE TABLE IF NOT EXISTS students (id INTEGER PRIMARY KEY, cohort TEXT NOT NULL, name TEXT NOT NULL, probability REAL NOT NULL CHECK(probability BETWEEN 0 AND 100), confirmed INTEGER NOT NULL CHECK(confirmed IN (0,1))); CREATE INDEX IF NOT EXISTS students_name ON students(name)");
  if (!db.prepare("PRAGMA table_info(students)").all().some(c=>c.name==="scale")) db.exec("ALTER TABLE students ADD COLUMN scale TEXT NOT NULL DEFAULT 'percent'");
}
function insert(db, rows) {
  const statement = db.prepare("INSERT INTO students(cohort,name,probability,confirmed,scale) VALUES(?,?,?,?,?)");
  for (const row of rows) statement.run(row.group, row.name, row.confirmed ? 100 : row.probability, Number(row.confirmed),row.scale || "percent");
}
function replaceGroups(rows) {
  mkdirSync(folder, {recursive:true, mode:0o700});
  const db = new DatabaseSync(filename);
  try {
    db.exec("PRAGMA busy_timeout=5000; BEGIN IMMEDIATE");
    initialize(db);
    const remove = db.prepare("DELETE FROM students WHERE cohort=?");
    for (const group of new Set(rows.map(row => row.group))) remove.run(group);
    insert(db, rows);
    db.exec("COMMIT");
  } catch (error) { if (db.isTransaction) db.exec("ROLLBACK"); throw error; }
  finally { db.close(); }
}
function demo() {
  const db = new DatabaseSync(":memory:");
  initialize(db);
  const names = [
    "강지후 권민재 김도윤 박건우 서준영 오민재 윤지호 이시우 정유찬 최주원 한서준",
    "강도겸 김우진 남시온 박민성 서준서 오시윤 유지후 이도겸 임태민 전해준 조이준 최연우 한지안",
    "고은서 김나윤 문예린 박하린 서다은 신채원 오서윤 유하은 이지우 전수아 최서연"
  ];
  const probabilities = [54, 68, 92, 63, 82, 46, 79, 52, 91, 89, 55, 68, 72];
  names.forEach((line, g) => insert(db, line.split(" ").map((name, i) => ({
    name, group:groups[g], confirmed:[1, 8, 10].includes(i), probability:probabilities[i]
  }))));
  return db;
}
const real = () => existsSync(filename);
function lookup(db, name) {
  const matches = db.prepare("SELECT id,cohort FROM students WHERE name=? LIMIT 2").all(name);
  if (!matches.length) return {message:"일치하는 이름을 찾지 못했어요. 이름을 다시 확인해 주세요."};
  if (matches.length > 1) return {message:"동명이인이 있어 이름만으로 구분하기 어려워요. 명단 관리자에게 문의해 주세요."};
  const {id, cohort} = matches[0];
  const list = db.prepare("SELECT * FROM students WHERE cohort=? ORDER BY id").all(cohort);
  list.sort((a,b) => collator.compare(a.name,b.name));
  const i = list.findIndex(row => row.id === id), current = list[i];
  const sides=[list.slice(0,i).reverse(),list.slice(i+1)].map(rows=>
    rows.map((row,index)=>({row,distance:index+1})));
  function balanced([left,right]) {
    const leftCount=Math.max(5,10-right.length);
    const rightCount=Math.max(5,10-left.length);
    return [...left.slice(0,leftCount),...right.slice(0,rightCount)];
  }
  function ranked(items,earth) {
    items.sort((a,b)=>Number(b.row.confirmed)-Number(a.row.confirmed)
      || a.distance-b.distance
      || (earth?-1:1)*(a.row.probability-b.row.probability)
      || collator.compare(a.row.name,b.row.name));
    return items.map(({row},index)=>({
      name:row.name,level:row.confirmed || index<3?"high":index<6?"medium":"low"
    }));
  }
  const anchors=[];
  const intervals=sides.map(side=>{
    const at=side.findIndex(item=>item.row.confirmed);
    if(at<0) return side;
    anchors.push(side[at]);
    return side.slice(0,at);
  });
  const basic=current.confirmed?[]:ranked(balanced(sides.map(side=>side.filter(item=>!item.row.confirmed))),false);
  const earth=ranked([...anchors,...balanced(intervals)],true);
  return {student:{name:current.name,confirmed:Boolean(current.confirmed)},group:cohort,basic,earth};
}
function search(name, sample) {
  if (!real()) return lookup(sample, name);
  const db = new DatabaseSync(filename,{readOnly:true});
  try {
    db.exec("BEGIN");
    return lookup(db,name);
  } finally { db.close(); }
}
module.exports = {groups, tidy, compact, groupOf, real, replaceGroups, demo, lookup, search};
