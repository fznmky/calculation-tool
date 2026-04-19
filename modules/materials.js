const { getDb } = require('../database/db');

function getAllMaterials() {
    const db = getDb();
    return db.prepare(`
        SELECT id, name, grade, type, density, rate_per_kg, rate_currency, last_updated
        FROM materials
        ORDER BY type, name, grade
    `).all();
}

function getMaterialById(id) {
    const db = getDb();
    return db.prepare('SELECT * FROM materials WHERE id = ?').get(id);
}

// Used by quotation engine — match by type and grade
function getMaterialByTypeAndGrade(type, grade) {
    const db = getDb();
    return db.prepare(
        'SELECT * FROM materials WHERE type = ? AND grade = ? LIMIT 1'
    ).get(type, grade);
}

function createMaterial(data) {
    const db = getDb();
    const { name, grade, type, density, rate_per_kg } = data;
    const result = db.prepare(`
        INSERT INTO materials (name, grade, type, density, rate_per_kg, last_updated)
        VALUES (?, ?, ?, ?, ?, datetime('now'))
    `).run(name, grade || null, type, density, rate_per_kg);
    return getMaterialById(result.lastInsertRowid);
}

function updateMaterial(id, data) {
    const db = getDb();
    const existing = getMaterialById(id);
    if (!existing) return null;

    const name = data.name ?? existing.name;
    const grade = data.grade ?? existing.grade;
    const type = data.type ?? existing.type;
    const density = data.density ?? existing.density;
    const rate_per_kg = data.rate_per_kg ?? existing.rate_per_kg;

    db.prepare(`
        UPDATE materials
        SET name = ?, grade = ?, type = ?, density = ?, rate_per_kg = ?, last_updated = datetime('now')
        WHERE id = ?
    `).run(name, grade, type, density, rate_per_kg, id);

    return getMaterialById(id);
}

function deleteMaterial(id) {
    const db = getDb();
    const result = db.prepare('DELETE FROM materials WHERE id = ?').run(id);
    return result.changes > 0;
}

module.exports = {
    getAllMaterials,
    getMaterialById,
    getMaterialByTypeAndGrade,
    createMaterial,
    updateMaterial,
    deleteMaterial,
};
