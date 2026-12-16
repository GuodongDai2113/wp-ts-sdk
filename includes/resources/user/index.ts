import type { WordPressContext } from "../../context.js";
import { contextQuery, checkedFields } from "../../controllers/internal.js";
import { assertPositiveId } from "../../shared/validation.js";
import type { ReadContext } from "../../shared/query.js";
import { checkOrderedQuery, type OrderedQuery } from "../collection-query.js";
import { definitions } from "../definitions.js";

interface Profile {
  name?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  url?: string;
  description?: string;
  locale?: string;
  nickname?: string;
  slug?: string;
  roles?: string[];
}
export interface User extends Profile {
  id: number;
  username?: string;
  link?: string;
  registeredDate?: string;
  capabilities?: Record<string, boolean>;
  extraCapabilities?: Record<string, boolean>;
  avatarUrls?: Record<string, string>;
}
export interface UserUpdateFields extends Profile {
  password?: string;
}
export interface UserCreateFields extends UserUpdateFields {
  username: string;
  email: string;
  password: string;
}
export interface UserDeleteOptions {
  force: true;
  reassign: number | false;
}

const orders = ["id", "include", "name", "registeredDate", "slug", "includeSlugs", "email", "url"] as const;
const columns = ["email", "name", "id", "username", "slug"] as const;
export interface UserQueryArgs extends OrderedQuery {
  orderBy?: (typeof orders)[number];
  slug?: string | string[];
  roles?: string[];
  capabilities?: string[];
  who?: "authors";
  hasPublishedPosts?: boolean | string[];
  searchColumns?: (typeof columns)[number][];
}
function strings(value: unknown) {
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || !v.trim()))
    throw new TypeError("Expected a string list.");
}

function query(args: UserQueryArgs) {
  checkOrderedQuery(args, orders, ["slug", "roles", "capabilities", "who", "hasPublishedPosts", "searchColumns"]);
  const slug = typeof args.slug === "string" ? [args.slug] : args.slug;
  for (const value of [
    slug,
    args.roles,
    args.capabilities,
    args.searchColumns,
    typeof args.hasPublishedPosts === "boolean" ? undefined : args.hasPublishedPosts,
  ]) {
    if (value !== undefined) strings(value);
  }
  if (args.searchColumns?.some((key) => !columns.includes(key))) throw new TypeError("Invalid searchColumns.");
  if (args.who !== undefined && args.who !== "authors") throw new TypeError("Invalid who.");
  return structuredClone({ ...args, slug });
}

const writable = [
  "name",
  "firstName",
  "lastName",
  "email",
  "url",
  "description",
  "locale",
  "nickname",
  "slug",
  "roles",
  "password",
];
function fields(input: UserUpdateFields, create = false) {
  const body = checkedFields(input, create ? [...writable, "username"] : writable);
  for (const [key, value] of Object.entries(body)) {
    if (key === "roles") strings(value);
    else if (typeof value !== "string") throw new TypeError("Expected string: " + key);
  }
  for (const key of ["username", "email", "password"] as const) {
    const value = (body as Partial<UserCreateFields>)[key];
    if ((create || value !== undefined) && !value?.trim()) throw new TypeError("Missing " + key);
  }
  return body;
}

function path(id: number) {
  assertPositiveId(id, "User id");
  return String(id);
}

export function createUserApi({ rest }: WordPressContext) {
  const users = rest.controller(definitions.users);
  async function remove(target: string, options: UserDeleteOptions) {
    const { force, reassign } = checkedFields(options, ["force", "reassign"]);
    if (force !== true) throw new TypeError("Explicit permanent deletion confirmation required.");
    if (reassign !== false) {
      assertPositiveId(reassign, "Reassign id");
      if (String(reassign) === target) throw new TypeError("Cannot reassign to the deleted user.");
    }
    return users.remove<User>(target, force, { force, reassign }, target === "me" ? undefined : Number(target));
  }
  return {
    async getUsers(args: UserQueryArgs = {}) {
      return users.page<User>(query(args));
    },
    async queryUsers(args: UserQueryArgs = {}) {
      const params = query(args);
      const { items, pagination } = await users.page<User>(params);
      return {
        params,
        users: items,
        userCount: items.length,
        foundUsers: pagination.total,
        maxNumPages: pagination.totalPages,
        pagination,
      };
    },
    iterateUsers: (args: UserQueryArgs = {}) => users.iterate<User>(query(args)),
    async getUser(id: number, context?: ReadContext) {
      return users.get<User>(path(id), contextQuery(context));
    },
    async getCurrentUser(context?: ReadContext) {
      return users.get<User>("me", contextQuery(context));
    },
    async createUser(input: UserCreateFields) {
      return users.post<User>(fields(input, true));
    },
    async updateUser(id: number, input: UserUpdateFields) {
      return users.post<User>(fields(input), path(id));
    },
    async updateCurrentUser(input: UserUpdateFields) {
      return users.post<User>(fields(input), "me");
    },
    async deleteUser(id: number, options: UserDeleteOptions) {
      return remove(path(id), options);
    },
    deleteCurrentUser: (options: UserDeleteOptions) => remove("me", options),
  };
}
