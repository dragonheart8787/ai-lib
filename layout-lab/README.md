# 重現布局比較

在 repo 根目錄執行 `npm ci --prefix layout-lab` 與 `node layout-lab/layouts.mjs .`。使用真實 Extended V2 節點、關係、中心性與 Louvain 社群，產出固定座標的 `atlas/layouts.js`。運算使用固定種子。執行時間取決於環境。

四種基礎引擎和一個混合布局使用同一份資料、尺度、碰撞修正及計分方法。交叉為節點中心的直線交叉數，排除共端點連線。網站線條可彎曲，實際視覺與估計有差異。
