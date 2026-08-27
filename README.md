# IEEE VIS 共著者ネットワーク

IEEE VIS（1990–2024）の論文メタデータ vispubdata から、著者の共著関係と論文の共著者関係を force-directed ネットワークとして描く静的サイトです。

公開先: <https://n1n9-jp.github.io/vispubdata/>

## できること

- **ノードの種類**: 著者ネットワーク（点=著者、線=共著した回数）と論文ネットワーク（点=論文、線=共通著者が2人以上いる論文同士）を切り替え
- **点の大きさ**: 論文数（論文モードでは著者数）／CrossRef 被引用数／IEEE Xplore ダウンロード数。表示中の集合の最大値を基準にした平方根スケール
- **絞り込み**: 年範囲、会議（Vis / InfoVis / VAST / SciVis）、論文数の下限
- **探索**: 著者名・論文タイトルの検索、点のクリックで詳細パネル（共著者、代表論文、引用数・DL数）、ドラッグ・ズーム・パン

色は会議を表します。著者ノードの色は、その著者が期間内に最も多く発表した会議です。

## 構成

| パス | 役割 |
| --- | --- |
| `index.html` | ページ本体。UI は Web Awesome 3.12.0 を CDN から読み込み |
| `style.css` | スタイル |
| `script.js` | グラフ構築と Canvas 描画（D3 force） |
| `scripts/build-data.js` | CSV から配信用 JSON を生成 |
| `data/vispubdata-network.json` | 配信用データ（生成物、リポジトリに同梱） |
| `vendor/d3.v7.min.js` | D3 v7.9.0 |

## データの生成

元データは vispubdata の **Main dataset** タブです。7MB の CSV はリポジトリに含めていないため、更新するには次の手順を踏みます。

1. [vispubdata](https://www.vispubdata.org/) の Google スプレッドシートから Main dataset を CSV でダウンロードし、`data/vispubdata.csv` として置く
2. `node scripts/build-data.js` を実行する

生成される JSON には `PaperType` が `C`（会議論文）または `J`（ジャーナル論文）の論文のみを収録し、著者名は索引化しています。各論文が持つ項目は、会議・年・タイトル・DOI・著者・受賞コード・`CitationCount_CrossRef`・`Downloads_Xplore` です。**アブストラクトは含めていません。**

ローカルで確認するには、リポジトリ直下で静的サーバを立ててください。

```bash
python3 -m http.server 8767 --bind 127.0.0.1
```

## ライセンスと出典

### データ

データは vispubdata に由来します。[vispubdata の License ページ](https://www.vispubdata.org/license)に従い、出所ごとに条件が異なります。

- **メタデータ全般**（タイトル、DOI、会議、年、受賞、CrossRef 由来の引用数）: **CC BY-NC 4.0**。CrossRef API から取得し vispubdata 側で手作業で整備されたもの、および受賞情報のように会議の記録から手集計されたものが含まれます
- **著者名**（`AuthorNames-Deduped`）: DBLP 由来で **CC0 1.0**
- **ダウンロード数**（`Downloads_Xplore`）: IEEE Xplore API 由来。利用にあたって追加の制限があり、とくに *"non-commercial educational, research, or scientific activities within Licensee's institution"* に限られます

したがって、このリポジトリのデータおよび本サイトの表示内容は**非営利の教育・研究・学術目的でのみ利用できます**。商用利用はできません。

なお、アブストラクトは IEEE の著作物であるため（vispubdata では CrossRef のメンバー規約に基づき再配布・再利用可能とされています）、本リポジトリでは配信用 JSON に含めていません。

### 出典（引用）

vispubdata を利用する場合は、以下を引用してください。

> Petra Isenberg, Florian Heimerl, Steffen Koch, Tobias Isenberg, Panpan Xu, Chad Stolper, Michael Sedlmair, Jian Chen, Torsten Möller, and John Stasko. vispubdata.org: A Metadata Collection about IEEE Visualization (VIS) Publications. *IEEE Transactions on Visualization and Computer Graphics*, 23(9):2199–2206, September 2017. doi: [10.1109/TVCG.2016.2615308](https://doi.org/10.1109/TVCG.2016.2615308)

```bibtex
@article{Isenberg:2017:VMC,
  author  = {Petra Isenberg and Florian Heimerl and Steffen Koch and Tobias Isenberg and
             Panpan Xu and Chad Stolper and Michael Sedlmair and Jian Chen and
             Torsten M{\"o}ller and John Stasko},
  title   = {vispubdata.org: A Metadata Collection about {IEEE} Visualization ({VIS}) Publications},
  journal = {IEEE Transactions on Visualization and Computer Graphics},
  year    = {2017},
  volume  = {23},
  number  = {9},
  month   = sep,
  pages   = {2199--2206},
  doi     = {10.1109/TVCG.2016.2615308}
}
```

### 依存ライブラリ

- [D3](https://d3js.org/) v7.9.0 — Copyright 2010–2023 Mike Bostock（ISC License）
- [Web Awesome](https://webawesome.com/) 3.12.0 — CDN から読み込み
- [Geist / Geist Mono](https://vercel.com/font) — Vercel（SIL Open Font License 1.1）。Google Fonts から読み込み

## デザイン

見た目は Vercel のデザインシステムに揃えています。色トークン（`#171717` / `#4d4d4d` / `#888888` / `#ebebeb` / `#fafafa` / リンク `#0070f3`）は [DesignMD の Vercel ページ](https://www.designmd.co/d/vercel)の light テーマを、角丸 6px（`--geist-radius`）と書体・コントロールの寸法は vercel.com の実測値を採用しました。

会議の4色は白地に合わせ、色相を保ったまま背景 `#fafafa` に対するコントラスト比が 4.5:1 で揃うよう明度を調整しています（`#5672b6` / `#c34f1d` / `#907013` / `#0f8087`）。
