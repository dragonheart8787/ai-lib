# AI Intelligence Atlas V3.1

AI 產業、基礎模型、訓練推論、半導體、雲端、Agent 與研究的證據圖譜。以 Obsidian Markdown 為資料母本，以 Cytoscape.js 呈現可操作的靜態網站。

[開啟公開工作區](https://dragonheart8787.github.io/ai-lib/) · [查看版本比較](https://dragonheart8787.github.io/ai-lib/?view=comparison) · [V1 備份分支](https://github.com/dragonheart8787/ai-lib/tree/archive/v1-course-release) · [V2 備份分支](https://github.com/dragonheart8787/ai-lib/tree/archive/v2-atlas)

| 快照 | 節點 | 關係 | 原始來源 |
| --- | ---: | ---: | ---: |
| Original Before | 30 | 35 | 19 |
| Original After | 61 | 83 | 44 |
| Extended V2 | 110 | 152 | 86 |

## 日常操作

- 語意社群以 Louvain 分群與 D3 Force 布局呈現九個群落，為預設視圖。自然星系使用 D3 Force，橋接網路使用 ForceAtlas2，突出高仲介節點的跨社群連線。三者皆使用同一批節點與邊。
- 語意縮放依全覽、中景與近景調整節點名稱、箭頭與關係標籤。標籤在視窗座標中避開節點與彼此。
- 全文搜尋含別名、摘要及 Markdown。篩選可按節點類別、群集、關係群與精確關係組合。
- 點節點查看導讀和原始筆記。點線可看到箭頭所使用的來源、證據日期及對應原始 Markdown。
- 路徑以水平軸或手機上的垂直軸排列。點關係標籤可看證據，也可展開沿線的鄰居。共同鄰居使用雙向可達性。
- 從分析面板切換 Degree、Betweenness、PageRank、連通分量、社群及跨類別關係。排序與群組可點選。
- 支援 PNG、Markdown、JSON、CSV 與分享網址。公開站的 PNG 匯出是目前圖譜視口。

## 版本與資料

`before.html` 和 `after.html` 是原課程單檔版。首頁可用相同的新版視覺規則查看兩個歷史快照和 Extended V2。原始快照和作業架構可在備份分支與 Vault 查閱。

關係統計以唯一無向節點對為單位，同一關係的各份證據保留其實際方向。群集按實體及用途整理，社群另外以 Louvain 網路結構計算。方向會用於 PageRank；Degree、Betweenness 和連通分量以無向圖處理。三層節點尺寸使用度數與中介中心性，衡量選定快照內的連線結構。原始兩版各有 7 種節點類型。Extended V2 有 8 種，新增「研究」類。

## 專案架構

| 路徑 | 用途 |
| --- | --- |
| `index.html` | 進入 Atlas 工作區 |
| `atlas/atlas.css` | 版面、主題和響應式規則 |
| `atlas/graph.js` | Cytoscape 渲染、圖層、標籤避讓、小地圖、PNG |
| `atlas/app.js` | 查詢、探索、比較、分析、匯出 |
| `atlas/layouts.js`、`layout-lab/` | 固定種子的候選布局及可重跑的比較程式 |
| `atlas/data.js` | 從 Markdown 快照生成的圖譜與指標 |
| `atlas/cytoscape.min.js` | 本地 Cytoscape.js 3.33.1，附 MIT 授權 |

網站由 GitHub Pages `main / (root)` 部署，無後端、外部 CDN 或帳號依賴。Vault 的 `操作說明/Atlas 開發` 保留知識快照編譯工具與重建方式。來源核對、分析範圍與變更處理原則見 `AGENTS.md`。
