import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

function load(realm, id) {
    const db = JSON.parse(readFileSync(new URL('../dist/Database/' + realm + '.json', import.meta.url), 'utf8'));
    assert.equal(db.realmId, id);
    assert.equal(db.realm, realm);
    assert.equal(db.maps.length, db.totalMaps);
    assert.equal(new Set(db.maps.map(m => m.id)).size, db.totalMaps);
    const multi = db.maps.filter(m => m.difficulties.length > 1).length;
    assert(multi > 0);
    const boards = db.maps.flatMap(m => m.difficulties);
    const stars = new Map(boards.map(b => [b.leaderboardId, b.stars]));
    assert.equal(stars.size, boards.length);
    console.log(realm, db.totalMaps, 'maps,', multi, 'multi,', boards.length, 'boards');
    return stars;
}
const a = load('Default', 1), b = load('PPv3', 2);
const changed = [...a].filter(([id, stars]) => b.has(id) && b.get(id) !== stars);
assert(changed.length > 0);
console.log(changed.length, 'different star ratings');
