# MORNING FACE

朝の顔の比（あごの幅÷目尻の間など）を測って記録し、体重計の値と一緒に動くかを確かめるアプリ。

- 顔の目印は [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker)（tasks-vision 1.2.3）でスマホの中で取る。写真は残さず、数字だけを端末に保存する
- 一度ネットありで開いてカメラを使えば、以後はネット無しでも測れる（`sw.js`）
- 公開ページ：https://slothfront.github.io/morning-face/
