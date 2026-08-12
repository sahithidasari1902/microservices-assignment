const { randomUUID } = require("crypto");

/**
 * Minimal in-memory persistence layer.
 *
 * Kept intentionally simple for the assignment so the service has zero
 * external DB dependency and is trivial to run locally. The rest of the
 * codebase only talks to this module through the methods below, so in a
 * real deployment this file is the *only* thing you'd replace with a
 * Postgres/Mongo repository - controllers and event publishing are
 * unaffected.
 */
class UserStore {
  constructor() {
    /** @type {Map<string, {id:string,name:string,email:string,passwordHash:string,createdAt:string,updatedAt:string}>} */
    this.usersById = new Map();
    this.idByEmail = new Map();
  }

  emailExists(email) {
    return this.idByEmail.has(email.toLowerCase());
  }

  create({ name, email, passwordHash }) {
    const id = randomUUID();
    const now = new Date().toISOString();
    const user = { id, name, email: email.toLowerCase(), passwordHash, createdAt: now, updatedAt: now };
    this.usersById.set(id, user);
    this.idByEmail.set(user.email, id);
    return user;
  }

  findById(id) {
    return this.usersById.get(id) || null;
  }

  findByEmail(email) {
    const id = this.idByEmail.get(email.toLowerCase());
    return id ? this.usersById.get(id) : null;
  }

  update(id, changes) {
    const user = this.usersById.get(id);
    if (!user) return null;
    const updated = { ...user, ...changes, updatedAt: new Date().toISOString() };
    this.usersById.set(id, updated);
    return updated;
  }

  delete(id) {
    const user = this.usersById.get(id);
    if (!user) return false;
    this.usersById.delete(id);
    this.idByEmail.delete(user.email);
    return true;
  }

  toPublic(user) {
    if (!user) return null;
    const { passwordHash, ...publicUser } = user;
    return publicUser;
  }
}

module.exports = new UserStore();
