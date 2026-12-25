# 在线活动配置管理 · v3 服务端对接

以下是前端期望的协议，尚未联调。默认 API 根地址为 `https://api.mugzone.net/api`，可由 `VITE_API_BASE` 覆盖。所有接口沿用现有 `key` / `uid` 鉴权参数（同 `/emiria/running/*`）；未登录或登录失效返回 `code = -1000`。

## 权限规则

- `group` 包含 `2`（Admin）的用户为管理员：始终可以访问配置和授权名单管理接口，**不需要**在授权名单中。
- 普通用户只有 `uid` 在“允许配置活动服务器的用户”名单中时才可访问配置读取/保存接口。
- 只有管理员可以读取、添加、删除授权名单；普通用户（包括已授权用户）调用名单接口返回 `code = -3`。
- 所有接口必须在服务端校验权限，前端隐藏入口仅作界面展示，不能作为安全边界。

## GET /emiria/online-event/access

前端在登录后和打开入口时调用，用于决定是否显示“配置活动服务器”入口及页面权限。

无额外参数，返回：

```json
{
  "code": 0,
  "data": {
    "allowed": true,
    "admin": false
  }
}
```

- `admin`：当前用户是否属于 Admin（group 2）。
- `allowed`：当前用户是否允许查看/保存在线活动配置（`admin || uid in allowlist`）。
- 未登录/登录失效返回 `code = -1000`。

## GET /emiria/online-event/config

需要 `allowed = true`，否则返回 `code = -3`。

返回当前保存的下发配置；尚未保存时返回空值/默认值：

```json
{
  "code": 0,
  "data": {
    "server": "https://events.example.com/",
    "whitelist": [
      "https://events.example.com/",
      "https://*.example.com/"
    ],
    "authMode": "storeKey",
    "authPath": "/__mav_auth"
  }
}
```

- `server`：字符串，活动服务器 base URL。
- `whitelist`：字符串数组。
- `authMode`：`""`（匿名访问）或 `"storeKey"`。
- `authPath`：字符串，默认 `/__mav_auth`；未配置时可返回空字符串，前端会用默认值填充。

## POST /emiria/online-event/config/save

需要 `allowed = true`，否则返回 `code = -3`。

`Content-Type: application/x-www-form-urlencoded`，请求体字段：

| 字段 | 必填 | 说明 |
|---|---|---|
| `server` | 是 | HTTPS 活动服务器 base URL |
| `whitelist` | 是 | **JSON 数组字符串**，例如 `["https://events.example.com/"]` |
| `authMode` | 是 | `""` 或 `"storeKey"` |
| `authPath` | 否 | 认证入口路径，空值时按 `/__mav_auth` 保存 |

成功返回：

```json
{ "code": 0, "message": "" }
```

错误：

- `-3`：无权限
- `-1`：参数校验失败（`message` 可返回具体原因）
- `-1000`：登录失效

服务端必须校验（前端也会做同样校验）：

- `server` 必须为 `https://` URL，不能包含 userinfo、query、fragment，路径不允许 `%2f`/`%5c`；保存时可规范化补全末尾 `/`；
- `whitelist` 必须至少 1 条、最多 100 条；每条必须为 `https://` URL，不允许 query/fragment/userinfo/空白/反斜杠，支持 `https://*.example.com/` 通配子域名，路径不允许 `.`/`..` 段和 `%2f`/`%5c`；
- 至少一条 whitelist 规则必须覆盖 `server`（同协议、host/通配 host、端口、路径匹配）；
- `authMode` 只能为 `""` 或 `"storeKey"`；
- `authMode = "storeKey"` 时，`authPath` 必须以单个 `/` 开头，不能包含 `//`、`://`、`?`、`#`、`\`、`%2f`/`%5c`、空白/控制字符、`.`/`..` 路径段；解析后必须与 `server` 同源，并被 `whitelist` 覆盖（默认 `/__mav_auth` 时同样校验）。

## 配置下发要求（重点）

保存成功后，官网 `GET /api/push/info/wt` 的响应 `custom` 对象中必须包含键 `online-event`，值为以下 JSON 的**字符串形式**（与 `custom` 现有其他键值一样）：

```json
{
  "server": "https://events.example.com/",
  "whitelist": [
    "https://events.example.com/",
    "https://*.example.com/"
  ],
  "authMode": "storeKey",
  "authPath": "/__mav_auth"
}
```

对应实际响应结构：

```json
{
  "code": 0,
  "news": [],
  "custom": {
    "online-event": "{\"server\":\"https://events.example.com/\",\"whitelist\":[\"https://events.example.com/\",\"https://*.example.com/\"],\"authMode\":\"storeKey\",\"authPath\":\"/__mav_auth\"}"
  },
  "banner": []
}
```

- 未配置在线活动或需要停用时，`custom` 中省略 `online-event` 键（不要下发空字符串/无效 JSON）。
- `push/info/wt` 必须保持匿名可访问，返回最新保存的配置，无需客户端发版。
- 保存接口可在现有 `web_config` 存储中新增/更新 `online-event` 键，但必须保证 `push/info/wt` 能读取到该值，且配置修改后立即（或在下一次请求）生效。

## GET /emiria/online-event/allowlist

仅 Admin（group 2）可访问，其他用户返回 `code = -3`。

返回授权用户列表（按 uid 排序即可）：

```json
{
  "code": 0,
  "data": {
    "list": [
      { "uid": 10002, "username": "helper" },
      { "uid": 10003 }
    ]
  }
}
```

- `uid`：数字，唯一，不允许 `<= 1` 的访客 UID。
- `username`：可选，用于前端展示；可取不到时省略，前端会显示 `—`。

## POST /emiria/online-event/allowlist/save

仅 Admin（group 2）可访问，其他用户返回 `code = -3`。

`Content-Type: application/x-www-form-urlencoded`，请求体：

| 字段 | 必填 | 说明 |
|---|---|---|
| `act` | 是 | `add` 或 `del` |
| `uid` | 是 | 目标用户 UID，正整数且 `> 1` |

成功返回：

```json
{ "code": 0, "message": "" }
```

错误：

- `-3`：非管理员
- `-1`：`act` 或 `uid` 非法
- `-1000`：登录失效

行为要求：

- `add` 写入授权名单；重复添加同一 uid 应幂等成功，不产生重复项。
- `del` 从名单移除；移除不存在的 uid 应幂等成功（或返回成功即可）。
- 管理员（group 2）不需要加入名单；即使不在名单中也始终 `allowed = true`。
- 授权名单变更后，`/emiria/online-event/access` 的结果应立即反映最新名单。

## 验收用例

1. Admin（group 2）调用 `access` 返回 `allowed=true, admin=true`；无论是否在名单中。
2. 普通用户未在名单：`access` 返回 `allowed=false, admin=false`；调用 config/allowlist 接口返回 `-3`。
3. 普通用户在名单：`access` 返回 `allowed=true, admin=false`；可读取/保存 config；调用 allowlist 接口返回 `-3`。
4. Admin 添加 UID 后，该 UID 再次调用 `access` 返回 `allowed=true`；删除后恢复 `allowed=false`。
5. 保存合法 config 后，`GET /api/push/info/wt` 的 `custom["online-event"]` 为合法 JSON 字符串且字段一致。
6. 非法 `server` / `whitelist` / `authPath`（HTTP、带 query、服务器不在白名单、authPath 跨源、通配符错误等）保存返回 `-1`，不覆盖旧配置。
7. 未配置/停用时不返回 `online-event` 键；旧客户端忽略该键，不受影响。
