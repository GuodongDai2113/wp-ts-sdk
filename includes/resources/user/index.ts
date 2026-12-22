import type { WordPressContext } from "../../context.js";
import { contextQuery, checkedFields } from "../../controllers/internal.js";
import { assertPositiveId } from "../../shared/validation.js";
import type { ReadContext } from "../../shared/query.js";
import { checkOrderedQuery, type OrderedQuery } from "../collection-query.js";
import { definitions } from "../definitions.js";

/** 用户响应与写入共用的资料字段。读取时，站点可能根据权限和上下文省略部分字段。 */
interface Profile {
  /** 公开显示名，可与登录名不同。 */
  name?: string;
  /** 个人资料中的名。 */
  firstName?: string;
  /** 个人资料中的姓。 */
  lastName?: string;
  /** 账户邮箱，创建时必填。 */
  email?: string;
  /** 个人网站地址，与站内作者页地址分开保存。 */
  url?: string;
  /** 作者简介，可用于作者归档页。 */
  description?: string;
  /** 用户界面语言，采用站点支持的区域代码。 */
  locale?: string;
  /** 账户昵称，可与公开显示名不同。 */
  nickname?: string;
  /** 作者归档链接使用的别名。 */
  slug?: string;
  /** 站点注册的角色标识列表，写入时使用标识而非显示名。 */
  roles?: string[];
}
/** 经资源控制器解码的用户。即使站点返回密码，解码器也会移除该字段。 */
export interface User extends Profile {
  /** 站点分配的正整数编号，用于按用户寻址。 */
  id: number;
  /** 账户登录名，仅在创建时可写。 */
  username?: string;
  /** 站内作者归档页地址。 */
  link?: string;
  /** 站点返回的注册时间字符串，保留原始时区表示。 */
  registeredDate?: string;
  /** 以权限标识为键的用户权限，包含角色授予的权限。 */
  capabilities?: Record<string, boolean>;
  /** 站点单独列出的附加权限，保留显式的 false 值。 */
  extraCapabilities?: Record<string, boolean>;
  /** 按头像像素尺寸索引的图片地址。 */
  avatarUrls?: Record<string, string>;
}
/** 局部更新只提交需要变更的资料，不允许更改登录名。 */
export interface UserUpdateFields extends Profile {
  /** 省略时保留原密码，提供时不能全为空白。 */
  password?: string;
}
/** 创建账户时必须同时提供登录名、邮箱和初始密码。 */
export interface UserCreateFields extends UserUpdateFields {
  /** 新账户的登录名，不能全为空白。 */
  username: string;
  /** 新账户的联系邮箱，由站点检查格式和可用性。 */
  email: string;
  /** 仅用于写入的初始密码，不会出现在返回的用户对象中。 */
  password: string;
}
/** 永久删除账户时必须明确指定其内容的处理方式。 */
export interface UserDeleteOptions {
  /** 用户没有回收站，调用方必须显式确认永久删除。 */
  force: true;
  /** 指定接收内容的其他用户编号。传 false 表示不转交，相关内容可能随账户删除。 */
  reassign: number | false;
}

const orders = ["id", "include", "name", "registeredDate", "slug", "includeSlugs", "email", "url"] as const;
const columns = ["email", "name", "id", "username", "slug"] as const;
/** 用户集合的筛选条件，支持按角色、权限和已发布内容筛选。 */
export interface UserQueryArgs extends OrderedQuery {
  /** 使用 SDK 字段名排序，includeSlugs 表示按传入的别名顺序排列。 */
  orderBy?: (typeof orders)[number];
  /** 按作者别名匹配，单值会规范化为数组。 */
  slug?: string | string[];
  /** 按站点角色标识筛选，例如 editor。 */
  roles?: string[];
  /** 按权限标识筛选，例如 edit_posts。 */
  capabilities?: string[];
  /** 传 authors 时将范围限制到作者。 */
  who?: "authors";
  /** 布尔值按是否发布过内容筛选，数组将发布记录限定到指定文章类型。 */
  hasPublishedPosts?: boolean | string[];
  /** 限定 search 匹配的用户字段，省略时由站点决定。 */
  searchColumns?: (typeof columns)[number][];
}
/** 列表允许为空，但每个元素都必须是含非空白字符的字符串。 */
function strings(value: unknown) {
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || !v.trim()))
    throw new TypeError("Expected a string list.");
}

/** 统一别名格式并复制筛选条件，避免调用方修改数组影响后续分页请求。 */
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
/** 创建和更新共用字段校验。仅创建时接受登录名，并要求三项账户凭据齐全。 */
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

/** 仅允许正整数进入编号路由，保留 me 给当前用户接口。 */
function path(id: number) {
  assertPositiveId(id, "User id");
  return String(id);
}

/** 将用户操作绑定到同一站点的字段映射和请求上下文。 */
export function createUserApi({ rest }: WordPressContext) {
  const users = rest.controller(definitions.users);
  /** 按编号删除时可在本地拒绝转交给本人。me 路由的实际身份由站点判断。 */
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
    /** 读取一页用户及站点返回的分页信息。 */
    async getUsers(args: UserQueryArgs = {}) {
      return users.page<User>(query(args));
    },
    /** 返回查询参数快照和分页统计，区分本页实际条数与站点报告的匹配总数。 */
    async queryUsers(args: UserQueryArgs = {}) {
      const params = query(args);
      const { items, pagination } = await users.page<User>(params);
      return {
        /** 已规范化的筛选条件，独立于调用方传入的数组。 */
        params,
        /** 本次响应中可见的用户。 */
        users: items,
        /** 本页实际返回的用户数。 */
        userCount: items.length,
        /** 站点报告的跨页匹配总数。 */
        foundUsers: pagination.total,
        /** 站点按本次分页大小计算的总页数。 */
        maxNumPages: pagination.totalPages,
        /** 保留控制器的分页信息，供通用列表组件使用。 */
        pagination,
      };
    },
    /** 从指定页码或偏移量开始按需加载，逐个产出用户。 */
    iterateUsers: (args: UserQueryArgs = {}) => users.iterate<User>(query(args)),
    /** 按编号读取用户，可见字段取决于请求上下文和站点权限。 */
    async getUser(id: number, context?: ReadContext) {
      return users.get<User>(path(id), contextQuery(context));
    },
    /** 通过 me 路由读取请求凭据对应的账户，无需预先查询编号。 */
    async getCurrentUser(context?: ReadContext) {
      return users.get<User>("me", contextQuery(context));
    },
    /** 创建账户并返回已移除密码的用户资料。 */
    async createUser(input: UserCreateFields) {
      return users.post<User>(fields(input, true));
    },
    /** 按编号更新指定字段，省略密码时不会提交密码变更。 */
    async updateUser(id: number, input: UserUpdateFields) {
      return users.post<User>(fields(input), path(id));
    },
    /** 只更新请求凭据对应的账户，不接受目标用户编号。 */
    async updateCurrentUser(input: UserUpdateFields) {
      return users.post<User>(fields(input), "me");
    },
    /** 永久删除指定账户，提交前检查内容接收人是否与目标用户相同。 */
    async deleteUser(id: number, options: UserDeleteOptions) {
      return remove(path(id), options);
    },
    /** 永久删除当前账户，后续请求可能无法再使用同一凭据。 */
    deleteCurrentUser: (options: UserDeleteOptions) => remove("me", options),
  };
}
