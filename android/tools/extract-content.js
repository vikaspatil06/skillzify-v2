"use strict";
// Run with --write to refresh lessons and enhanced reference fields.
// Default mode verifies committed assets against the site's catalog.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const web = path.resolve(__dirname, "../../assets/js");
const assets = path.resolve(__dirname, "../app/src/main/assets");
const read = name => JSON.parse(fs.readFileSync(path.join(assets, name + ".json"), "utf8"));
global.window = global;
for (const file of fs.readdirSync(web).filter(f => /^(lessons-.*|quiz-extra|paths-data|practice-data|reference-data|projects-data)\.js$/.test(f))) {
  require(path.join(web, file));
}
const catalog = read("lessons");
const bodies = new Map(Object.values(SkillzifyLessonContent).flat().map(l => [l.id, l]));
const lessons = LESSON_INDEX.map(({ id, title, section }) => {
  const lesson = bodies.get(id);
  assert.equal(lesson.title, title);
  assert.equal(lesson.section, section);
  const quiz = lesson.quiz.concat(SkillzifyQuizExtra[id] || []);
  for (const q of quiz) assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, id);
  return { ...lesson, quiz };
});
assert.equal(new Set(lessons.map(l => l.id)).size, bodies.size);
const ids = list => list.map(x => x.id).sort();
for (const [name, list] of [["exercises", SkillzifyPracticeData], ["projects", SkillzifyProjects], ["paths", SkillzifyPaths]]) {
  assert.deepEqual(ids(read(name)), ids(list), name);
}
for (const p of read("paths")) {
  const source = SkillzifyPaths.find(x => x.id === p.id);
  assert.deepEqual(p.steps.map(s => [s.type, s.ref]), source.steps.map(s => [s.t, s.id]), p.id);
}
const references = read("reference");
assert.deepEqual(references.map(r => r.name), SkillzifyReference.map(r => r.name));
const details = Object.fromEntries(SkillzifyReference.map(r => {
  assert.ok(bodies.has(r.lesson), r.name);
  return [r.name, { params: r.params, returns: r.returns || "", pitfalls: r.pitfalls || "",
    out: r.out || "", lesson: r.lesson, level: r.level || "" }];
}));
if (process.argv.includes("--write")) {
  if (!require("node:util").isDeepStrictEqual(catalog.lessons, lessons)) {
    fs.writeFileSync(path.join(assets, "lessons.json"), JSON.stringify({ ...catalog, lessons }, null, 2) + "\n");
  }
  fs.writeFileSync(path.join(assets, "reference-details.json"), JSON.stringify(details, null, 2) + "\n");
} else {
  assert.deepEqual(catalog.lessons, lessons);
  assert.deepEqual(read("reference-details"), details);
}
console.log("Android catalog verified:", lessons.length, "lessons,", lessons.flatMap(l => l.quiz).length,
  "questions,", references.length, "references,", SkillzifyPracticeData.length, "exercises,",
  SkillzifyProjects.length, "projects,", SkillzifyPaths.length, "paths.");
