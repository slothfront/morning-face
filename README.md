# MORNING FACE

顔の比（あごの幅÷目尻の間など）を測って記録し、体重計の値と一緒に動くかを確かめるアプリ。

- 顔の目印は [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker)（tasks-vision 1.2.3）でスマホの中で取る。写真は残さず、数字だけを端末に保存する
- 一度ネットありで開いてカメラを使えば、以後はネット無しでも測れる（`sw.js`）
- 公開ページ：https://slothfront.github.io/morning-face/

## Googleドライブとつなぐ（GAS）

- 受け口＝`gas/Code.gs`・`gas/appsscript.json`（記録の表と顔の写真を、本人のGoogleドライブのフォルダ「MORNING FACE」に置く）
- 合言葉はスクリプトプロパティ `MF_KEY`（コードにもリポジトリにも書かない）。受け口のURLは `index.html` の `GAS_URL`（合言葉が無いと何もできない）
- `gas/` を main に入れると、Actions が共通の「SLOTHFRONT 更新係」に合図して入れ替える（Secrets `GAS_UPDATER_URL`・`GAS_UPDATE_TOKEN`）
