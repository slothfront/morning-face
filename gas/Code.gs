/** MORNING FACE（顔の比で体重を追う試しのアプリ）の受け口 v1（2026-11-29）
 *  アプリ→このGASへ POST（Content-Type: text/plain）で {action, key, ...} を送る。PRACTICE NOTE・LEARN FOREVER と同じ形。
 *  - push    ：アプリの記録（日ごと）を受け取り、表の記録と合わせて残す。合わせた結果を返す
 *  - pull    ：表の記録を返す（スマホを替えたとき・別の端末で開いたとき）
 *  - photo   ：その日の顔の写真（JPEG・顔の周りだけ切り出したもの）を Drive「MORNING FACE/写真」に mf_YYYY-MM-DD.jpg で残す（同じ日は入れ替え）
 *  - getPhoto：その日の写真を返す（見比べる画面用）
 *  - photos  ：写真のある日付の一覧
 *  合言葉＝スクリプトプロパティ MF_KEY（sub-brainにもチャットにも書かない）。
 *  置き場＝setupMorningFace が作る Drive のフォルダ「MORNING FACE」（中に表「MORNING FACE 記録」と「写真」）。IDはスクリプトプロパティに入るので、フォルダを動かしても動く。 */
const TZ = 'Asia/Tokyo';
const SHEET_NAME = '記録';
const HEAD = ['日付', 'あご', '下顔', '頬', 'あご÷高さ', '体重', '測った時刻', 'データ'];

function doGet() {
  return out_({ ok: true, app: 'MORNING FACE', v: 1 });   // 生きているかの確かめだけ（中身は返さない）
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'bad request' }); }
  const P = PropertiesService.getScriptProperties();
  const key = P.getProperty('MF_KEY');
  if (!key) return out_({ ok: false, error: 'MF_KEY is not set' });
  if (req.key !== key) return out_({ ok: false, error: 'key' });
  if (!P.getProperty('MF_SHEET')) return out_({ ok: false, error: 'setupMorningFace を先に実行してください' });
  try {
    if (req.action === 'pull') return out_({ ok: true, days: readDays_() });
    if (req.action === 'push') return out_(push_(req.days || {}));
    if (req.action === 'photo') return out_(savePhoto_(String(req.date || ''), String(req.b64 || '')));
    if (req.action === 'getPhoto') return out_(getPhoto_(String(req.date || '')));
    if (req.action === 'photos') return out_({ ok: true, dates: photoDates_() });
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    console.error(err);
    return out_({ ok: false, error: String(err).slice(0, 200) });
  }
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- 最初に1回だけ（エディタで実行） ----------
function setupMorningFace() {
  const P = PropertiesService.getScriptProperties();
  if (P.getProperty('MF_SHEET')) { Logger.log('作成済みです：' + SpreadsheetApp.openById(P.getProperty('MF_SHEET')).getUrl()); return; }
  const folder = DriveApp.createFolder('MORNING FACE');
  const photos = folder.createFolder('写真');
  const ss = SpreadsheetApp.create('MORNING FACE 記録');
  DriveApp.getFileById(ss.getId()).moveTo(folder);
  const sh = ss.getSheets()[0];
  sh.setName(SHEET_NAME);
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.hideColumns(HEAD.length);   // データ（アプリが読み書きする元の形）は隠しておく
  P.setProperties({ MF_FOLDER: folder.getId(), MF_PHOTOS: photos.getId(), MF_SHEET: ss.getId() });
  Logger.log('作りました：' + ss.getUrl());
  if (!P.getProperty('MF_KEY')) Logger.log('スクリプトプロパティ MF_KEY（合言葉）をまだ入れていません');
}

// ---------- 記録 ----------
// 1日分＝{t: 測った時刻, m: {J,G,C,JH}, q: {...}, w: 体重, wt: 体重を入れた時刻, dt: 消した時刻}
// 合わせ方（アプリと同じ）：比は t の新しい方・体重は wt（無ければ t）の新しい方・消した時刻は大きい方
function mergeDay_(a, b) {
  if (!a) return b; if (!b) return a;
  const o = {};
  const ta = a.t || '', tb = b.t || '';
  const mSrc = tb > ta ? b : a;
  if (mSrc.t) { o.t = mSrc.t; if (mSrc.m) o.m = mSrc.m; if (mSrc.q) o.q = mSrc.q; }
  const wa = a.wt || a.t || '', wb = b.wt || b.t || '';
  const wSrc = wb > wa ? b : a;
  if (wSrc.w !== undefined) { o.w = wSrc.w; if (wSrc.wt) o.wt = wSrc.wt; }
  const d = (a.dt || '') > (b.dt || '') ? a.dt : b.dt;
  if (d) o.dt = d;
  return o;
}

function sheet_() {
  return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('MF_SHEET')).getSheetByName(SHEET_NAME);
}

function readDays_() {
  const sh = sheet_(), n = sh.getLastRow() - 1, days = {};
  if (n < 1) return days;
  sh.getRange(2, 1, n, HEAD.length).getValues().forEach(function (r) {
    const k = typeof r[0] === 'string' ? r[0] : Utilities.formatDate(new Date(r[0]), TZ, 'yyyy-MM-dd');
    try { days[k] = JSON.parse(r[HEAD.length - 1]); } catch (e) { /* 壊れた行は飛ばす */ }
  });
  return days;
}

function push_(incoming) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_(), cur = readDays_(), rows = {};
    const n = sh.getLastRow() - 1;
    if (n > 0) sh.getRange(2, 1, n, 1).getValues().forEach(function (r, i) {
      const k = typeof r[0] === 'string' ? r[0] : Utilities.formatDate(new Date(r[0]), TZ, 'yyyy-MM-dd');
      rows[k] = i + 2;
    });
    Object.keys(incoming).forEach(function (k) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
      const merged = mergeDay_(cur[k], incoming[k]);
      if (JSON.stringify(merged) === JSON.stringify(cur[k])) return;
      cur[k] = merged;
      const row = rowValues_(k, merged);
      if (rows[k]) sh.getRange(rows[k], 1, 1, HEAD.length).setValues([row]);
      else { sh.appendRow(row); rows[k] = sh.getLastRow(); }
    });
    return { ok: true, days: cur, at: new Date().toISOString() };
  } finally { lock.releaseLock(); }
}

function rowValues_(k, d) {
  const alive = !(d.dt && d.dt >= (d.t || '') && d.dt >= (d.wt || ''));
  const m = alive && d.m ? d.m : {};
  const f = function (v) { return typeof v === 'number' ? Math.round(v * 100) / 100 : ''; };
  const wOk = alive && typeof d.w === 'number' && !(d.dt && d.dt >= (d.wt || d.t || ''));
  // 日付は先頭に ' を付けて文字のまま入れる（表が日付の形に変えると、同じ日を見分けられなくなるため＝PRACTICE NOTEのジャンプの不具合の教訓）
  return ["'" + k, f(m.J), f(m.G), f(m.C), f(m.JH), wOk ? d.w : '',
    d.t ? Utilities.formatDate(new Date(d.t), TZ, 'yyyy-MM-dd HH:mm') : '', JSON.stringify(d)];
}

// ---------- 写真 ----------
function photoFolder_() { return DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('MF_PHOTOS')); }

function savePhoto_(date, b64) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: 'date' };
  if (!b64 || b64.length > 4 * 1024 * 1024) return { ok: false, error: 'size' };
  const name = 'mf_' + date + '.jpg', folder = photoFolder_();
  const blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', name);
  if (blob.getBytes().length < 200 || blob.getBytes()[0] !== -1) return { ok: false, error: 'not jpeg' };   // JPEG は FF D8 で始まる
  const it = folder.getFilesByName(name);
  while (it.hasNext()) it.next().setTrashed(true);   // 同じ日は入れ替え（古い方はゴミ箱＝30日は戻せる）
  folder.createFile(blob);
  return { ok: true, date: date };
}

function getPhoto_(date) {
  const it = photoFolder_().getFilesByName('mf_' + date + '.jpg');
  while (it.hasNext()) {
    const f = it.next();
    if (!f.isTrashed()) return { ok: true, date: date, b64: Utilities.base64Encode(f.getBlob().getBytes()) };
  }
  return { ok: false, error: 'none' };
}

function photoDates_() {
  const it = photoFolder_().getFiles(), list = [];
  while (it.hasNext()) {
    const f = it.next(), m = /^mf_(\d{4}-\d{2}-\d{2})\.jpg$/.exec(f.getName());
    if (m && !f.isTrashed()) list.push(m[1]);
  }
  return list.sort();
}
