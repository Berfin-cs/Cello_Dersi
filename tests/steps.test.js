// Çalıştır: node frontend/tests/steps.test.js
const assert = require("assert");
const { buildSteps, playedLength } = require("../js/steps.js");
const label = s => s.map(([a, b]) => (a === b ? `${a + 1}` : `${a + 1}-${b + 1}`)).join(" ");

assert.strictEqual(label(buildSteps(0, 2)), "1 2 1-2 3 1-3");                       // tasarım belgesindeki kriter
assert.strictEqual(label(buildSteps(2, 4)), "3 4 3-4 5 3-5");                       // elle seçilen aralık
assert.strictEqual(label(buildSteps(0, 7, 4)), "1 2 1-2 3 1-3 4 1-4 5 6 5-6 7 5-7 8 5-8 1-8");
assert.strictEqual(label(buildSteps(0, 8, 4)).split(" ").slice(-3).join(" "), "1-8 9 1-9");   // tek kısımlık son blok
assert.strictEqual(label(buildSteps(0, 3, 4)), label(buildSteps(0, 3)));            // kısa parçada blok yok
assert.strictEqual(playedLength(buildSteps(0, 19)), 229);                           // belgedeki hesap
assert.ok(playedLength(buildSteps(0, 19, 4)) < 140);
console.log("adım testleri geçti:", playedLength(buildSteps(0, 19)), "→", playedLength(buildSteps(0, 19, 4)), "kısım (20 kısımlık parça)");
