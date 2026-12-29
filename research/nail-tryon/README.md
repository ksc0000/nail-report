# ネイル試着の試作（PC・ローカル専用）

手の写真を1枚開くと、爪を自動で探し、輪郭に合わせて色を乗せる試作です。製品コードではありません。iOS へ移すための、動く見本として置いています。計画は [`docs/product/TRYON_RELEASE_PLAN.md`](../../docs/product/TRYON_RELEASE_PLAN.md) を見てください。

## 中身

| ファイル | 役目 | iOS へ移すか |
|---|---|---|
| `nailpaint.js` | 爪の輪郭（10個の数）と色の塗り方。依存なし | 移す |
| `nailfit.py` | 切り抜いた範囲に輪郭を合わせる | 移す（最適化の書き直しが必要） |
| `server.py` の `refine` | 向きと幅から切り抜き、輪郭を1本ずつ仕上げる | 移す |
| `server.py` の `find` / `pick` / `axis` | 写真全体から爪を探す | 移さない。iOS は Vision の指先を使う |
| `worker.py` | SAM 2.1 small を CPU で動かす | Core ML 版に置き換える |
| `app.js` / `index.html` | 試すための画面 | 操作だけ参考にする |

## 動かし方

必要なもの：Python、`numpy` `opencv-python` `scipy` `pillow`、`torch` `torchvision` `transformers`、手元に置いた `facebook/sam2.1-hiera-small`。自動では何もダウンロードしません。

```
python server.py        # http://127.0.0.1:8794/
```

- `NT_SAM_MODEL`：モデルのフォルダ（省略すると Hugging Face のキャッシュを使う）
- `NT_SAM_PYTHON`：torch を別の環境に入れている時の Python
- `samples/` に自分の JPEG を置くと、見本のボタンになります

## 写真の扱い

127.0.0.1 だけで動き、写真を外へ送りません。開いた写真は `work/` に一時保存し、次の写真を開く時に消します。**手の写真はコミットしないでください**（`.gitignore` 済み）。
