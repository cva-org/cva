import { randomUUID } from 'node:crypto';
import type { AuthUserTransaction } from '#/modules/auth/ports/auth-users.js';
import type { User } from '#/modules/users/users.model.js';

export function createFakeUsersRepository(initial: readonly User[]): AuthUserTransaction {
  const users = initial.map((user) => ({ ...user }));
  const byId = (id: string) => users.find((user) => user.id === id);

  return {
    async findByEmail(email) {
      return users.find((user) => user.email === email);
    },
    async lockById(id) {
      const user = byId(id);
      return user && { ...user };
    },
    async createIfEmailFree(params) {
      if (users.some((user) => user.email === params.email)) return undefined;
      const now = new Date();
      const user: User = {
        ...params,
        cinemaId: params.cinemaId ?? null,
        id: randomUUID(),
        phone: null,
        dateOfBirth: null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      users.push(user);
      return { ...user };
    },
    async updateProfile(id, params) {
      const user = byId(id);
      if (!user) return undefined;
      if (params.fullName !== undefined) user.fullName = params.fullName;
      user.updatedAt = new Date();
      return { ...user };
    },
    async markEmailVerified(id, at) {
      const user = byId(id);
      if (!user) return;
      user.emailVerifiedAt = at;
      user.updatedAt = at;
    },
  };
}
