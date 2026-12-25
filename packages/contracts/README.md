# @repo/contracts

Plain constants, types and small helpers shared by the services and the webs: roles, permissions,
catalog constants, response envelopes. No framework and no validation library.

Import from the package root: `import { can, ROLES } from '@repo/contracts'`. Run `pnpm build` after a
change, because consumers read `dist`.
