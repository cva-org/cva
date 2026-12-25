import { getGetUserQueryKey, getListUsersQueryKey } from '@/api/generated/endpoints/users/users';
import type { ListUsersParams } from '@/api/generated/model';

/** Query keys shared by every admin user page, so mutations update the exact cached entries. */
export const userQueryKeys = {
  lists: () => getListUsersQueryKey(),
  list: (params?: ListUsersParams) => getListUsersQueryKey(params),
  detail: (id: string) => getGetUserQueryKey(id),
};
