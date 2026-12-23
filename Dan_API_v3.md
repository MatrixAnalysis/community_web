# 玩家段位认证 V49 · v3 服务端对接

以下是前端期望的协议，尚未联调。默认 API 根地址为 https://api.mugzone.net/api，可由 VITE_API_BASE 覆盖。

## 资料与偏好

- GET /player/info?touid=100704 保留现有字段，在 data 增加 showDanCertification 和 showDanRating。取值为数字 1 开启、0 隐藏、null 默认开启。不要返回字符串。缺少前者时不请求段位，缺少后者时不显示能力分析。
- POST /player/info 沿用现有表单和鉴权，保存上述两个字段，未传保持原值，只允许本人修改。成功返回 {"code":0}。资料和段位缓存同步更新。
- 隐藏认证时，公开查询不得返回成绩或能力数据。仅隐藏能力时，移除各系列 rating（包含后光）。直接请求也应执行权限检查。

## GET /player/dan?touid=100704

成功响应示例，所有 ID 和成绩仅作结构示意，不能用于正式映射。

```json
{
  "code": 0,
  "data": {
    "uid": 100704,
    "sets": [{
      "series": "v3", "mode": 0, "keyCount": 4, "version": "v3",
      "courses": [{
        "cid": 12345, "label": "Ex-Final", "mark": "EX-FINAL", "group": "Extra",
        "standard": {
          "status": "PASS", "line": 96.5,
          "play": {"client":"Malody V","judge":"C","acc":96.77,"date":"2026-12-23","stats":[13599395,1513,10975,589,120,109]},
          "best": {"client":"Malody V","judge":"C","acc":97.01,"date":"2026-12-24"},
          "singles": [{"skill":"Jack","cid":12346,"title":"Example","status":"NONE","line":96.5}]
        },
        "gokou": {"status":"NONE","line":96.5}
      }]
    }]
  }
}
```

- data.uid 必须为数字且与 touid 相同。空 sets 会隐藏整个模块。要展示未挑战的段位，返回完整课程及 NONE。
- series / mode / keyCount / SID 分别为 v3 / 0 / 4 / 5000、6000，6k / 0 / 6 / 17340，ring / 6 / 省略 / 5210，catch / 3 / 省略 / 6767。4K v4 由前端预留。SID 用于后端定位谱集，整段和单谱分别按真实 CID 关联。
- courses 必须按段位从低到高排列，常规在前、发狂在后。最后一条 PASS 为生涯最高。mark 使用 REG-00 至 REG-10、EX-01 至 EX-09、EX-FINAL，无字标时省略并使用 label。
- standard 必填，gokou 仅适用于支持后光的系列。play 为首次合格记录，未过时可给最佳尝试。best 为对应轨道更高的历史最佳。singles 保存各单谱结果，first 可附首次结果。stats 顺序为总分、最大连击、BEST、COOL、GOOD、MISS。acc 和 line 均用百分数数值。
- 服务端核验判定、原始精度、MOD 和暂停。Ring 要求 E 判 ≥97%，6K 与 Catch 要求 C 判 ≥96%，这三者均无 MOD、无暂停。4K v3 按客户端与段位区分，Malody V 常规 0–5、6–10、发狂 1–5、6–Final 分别为 95%、95.5%、96%、96.5%，4.3.7 常规 95%、发狂 96%。标准与后光分开统计。其他条件满足且低于线不超过 0.05 个百分点为 Choke。未挑战 NONE。
- rating 可选。lifetime 为生涯，year 为近一年，gokou 下同。评分算法需与维护者确认。不要向正式接口写入演示成绩。

## V50 在线排行榜状态

服务端根据官方排行榜配置，在 data.sets 每个系列上返回布尔值 leaderboardOpen。6K、Ring、Catch 分别判断。关闭时仍须返回系列，courses 传空数组，省略 rating。以下为关闭示例，并非实际开放状态。

```json
[
  {"series":"6k","mode":0,"keyCount":6,"version":"v1","leaderboardOpen":false,"courses":[]},
  {"series":"ring","mode":6,"version":"v1","leaderboardOpen":false,"courses":[]},
  {"series":"catch","mode":3,"version":"v1","leaderboardOpen":false,"courses":[]}
]
```

false 显示“该段位未开放在线排行榜，暂时无法获取段位成绩”，忽略残留成绩和评分。true 按原协议返回可用成绩或 NONE。缺字段兼容旧接口，不推断关榜。请求失败、隐私隐藏和玩家无成绩均不能当作关榜。不要省略关闭的系列或只返回空 sets。4K v3 不受影响，4K v4 继续预留。

## 前端类型原文

```ts
export type DanPlay = {
  client: string
  judge: 'A' | 'B' | 'C' | 'D' | 'E'
  acc: number
  date: string
  stats?: [number, number, number, number, number, number]
}
type DanResult = {
  status: 'PASS' | 'Choke' | 'FAIL' | 'NONE'
  line: number
  play?: DanPlay
}
export type DanRecord = DanResult & {
  best?: DanPlay
  singles?: (DanResult & { skill: string; cid: number; title: string; first?: DanResult })[]
}
export type DanRating = {
  score: string
  max: number
  axes: { name: string; value: number; label: string; cid: number }[]
}
export type DanSet = {
  leaderboardOpen?: boolean
  series?: 'v3' | 'v4' | '6k' | 'ring' | 'catch'
  name?: string
  mode: number
  keyCount?: number
  version: string
  courses: {
    cid: number
    label: string
    mark?: string
    group?: string
    standard: DanRecord
    gokou?: DanRecord
  }[]
  rating?: { lifetime?: DanRating; year?: DanRating; gokou?: { lifetime?: DanRating; year?: DanRating } }
}
```
