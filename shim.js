/* まどか営業ナンバーアプリ（PWA）：数字はデータの出し口（製作進捗表API → ライブラリ Eigyo）から、合言葉つきで毎回取りに行く。
   合言葉は営業ナンバー本体（Google のログイン）が、数字の表を読める会社のアカウントにだけ出す。手元には合言葉だけを置き、数字は置かない。 */
(function () {
  var CFG = window.APP_CFG || {};
  var KEY = 'eigyoToken';
  function token() { try { return localStorage[KEY] || ''; } catch (_) { return ''; } }
  function setToken(t) { try { if (t) localStorage[KEY] = t; else delete localStorage[KEY]; } catch (_) {} }
  function fromHash() {
    var m = /[#&]t=([A-Za-z0-9._-]+)/.exec(location.hash || '');
    if (!m) return false;
    setToken(m[1]); history.replaceState(null, '', location.pathname + location.search); return true;
  }
  fromHash();
  window.addEventListener('hashchange', function () { if (fromHash()) { hideLogin(); boot(); } });

  function post(body) {
    return fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { if (!r.ok) throw new Error('通信できませんでした（' + r.status + '）'); return r.json(); });
  }

  /* 起動：数字を取ってから、画面の本体を動かす */
  var started = false;
  function msg(t, retry) {
    var d = document.getElementById('appwait');
    if (!d) { d = document.createElement('div'); d.id = 'appwait'; document.body.prepend(d); }
    d.innerHTML = '<p></p>' + (retry ? '<button type="button">もう一度読む</button>' : '');
    d.firstChild.textContent = t;
    if (retry) d.querySelector('button').onclick = boot;
  }
  function boot() {
    if (started) return;
    if (!token()) { showLogin(); return; }
    msg('数字を読んでいます…');
    post({ fn: 'eData', token: token() }).then(function (d) {
      if (d.error === 'login') { setToken(''); showLogin(); return; }
      if (d.error) throw new Error(d.error);
      started = true;
      var w = document.getElementById('appwait'); if (w) w.remove();
      window.__D = d.result;
      var src = document.getElementById('app-main');
      var s = document.createElement('script'); s.text = src.textContent; document.body.appendChild(s);
    }).catch(function (e) {
      msg(navigator.onLine ? ('読めませんでした：' + e.message) : 'インターネットにつながっていません。つながったら自動で読み直します', true);
    });
  }
  window.addEventListener('online', function () { if (!started) boot(); });

  /* 得意先の月別（画面の google.script.run.getCustMonthly）を、出し口への問い合わせに置き換える */
  function runner() {
    var ok = null, ng = null;
    var o = new Proxy({}, { get: function (_, k) {
      if (k === 'withSuccessHandler') return function (f) { ok = f; return o; };
      if (k === 'withFailureHandler') return function (f) { ng = f; return o; };
      if (k === 'withUserObject') return function () { return o; };
      return function () {
        var a = [].slice.call(arguments); if (k === 'getBukken') a = ['bk:' + a[0]]; // 物件も得意先と同じ口で受け取る
        if (k !== 'getCustMonthly' && k !== 'getBukken') { ng && ng(new Error('アプリでは使えません')); return; }
        post({ fn: 'eCust', token: token(), args: a }).then(function (d) {
          if (d.error === 'login') { setToken(''); started = false; showLogin(); throw new Error('ログインし直してください'); }
          if (d.error) throw new Error(d.error);
          ok && ok(d.result);
        }).catch(function (e) { ng && ng(e); });
      };
    } });
    return o;
  }
  window.google = { script: { get run() { return runner(); } } };

  /* ログイン：営業ナンバー本体（Google のログイン）を開き、開けた人にだけ合言葉を渡す */
  var poll = null, nonce = '';
  function rnd() { var a = new Uint8Array(18); crypto.getRandomValues(a); return Array.from(a, function (x) { return 'abcdefghijkmnpqrstuvwxyz23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[x % 56]; }).join(''); }
  function claim() {
    if (!nonce) return;
    post({ fn: 'eClaim', n: nonce }).then(function (d) {
      if (d.token) { setToken(d.token); nonce = ''; clearInterval(poll); hideLogin(); boot(); }
    }).catch(function () {});
  }
  function startLogin() {
    nonce = rnd();
    var url = CFG.login + '?app=login&n=' + nonce;
    var w = window.open(url, '_blank');
    if (!w) location.href = url;
    document.getElementById('applogin-msg').textContent = 'Google の画面で、会社のアカウントでログインしてください。「登録しました」と出たら、その画面を閉じてこのアプリに戻ってください。';
    clearInterval(poll); poll = setInterval(claim, 2500);
    setTimeout(function () { clearInterval(poll); }, 15 * 60 * 1000);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) claim(); });
  function el() {
    var d = document.getElementById('applogin');
    if (d) return d;
    d = document.createElement('div'); d.id = 'applogin';
    d.innerHTML = '<div class="b"><div class="logo">営</div><h2>まどか営業ナンバー</h2><p>はじめに1回だけ、会社の Google アカウントでログインします。</p>' +
      '<button type="button" id="applogin-go">会社のアカウント（@spmadoka.co.jp）でログイン</button><p class="s" id="applogin-msg">押すと Google の画面が開きます。数字の表を見られる人だけが使えます。</p></div>';
    document.body.appendChild(d);
    document.getElementById('applogin-go').onclick = startLogin;
    return d;
  }
  var st = document.createElement('style');
  st.textContent = '#applogin[hidden]{display:none!important}#applogin{position:fixed;inset:0;z-index:9999;background:rgba(10,30,31,.94);display:flex;align-items:center;justify-content:center;padding:24px;font-family:"Hiragino Sans","Noto Sans JP",system-ui,sans-serif}' +
    '#applogin .b{background:#fff;color:#18212C;border-radius:18px;padding:28px 24px;max-width:380px;width:100%;text-align:center}' +
    '#applogin .logo{width:64px;height:64px;margin:0 auto 10px;border-radius:16px;background:#0f3d3e;color:#fff;font-size:34px;font-weight:700;display:grid;place-items:center;border-bottom:6px solid #e9b949}' +
    '#applogin h2{margin:0 0 8px;font-size:20px}#applogin p{margin:0 0 16px;line-height:1.6;font-size:14px}#applogin .s{color:#6E7886;font-size:12.5px;margin:14px 0 0}' +
    '#applogin button{width:100%;font:inherit;font-weight:700;font-size:16px;padding:13px;border:0;border-radius:12px;background:#1a73e8;color:#fff;cursor:pointer}' +
    '#appwait{max-width:520px;margin:40px auto;padding:20px;text-align:center;font-family:"Hiragino Sans","Noto Sans JP",system-ui,sans-serif;color:#4A5563}#appwait button{font:inherit;padding:10px 18px;border-radius:10px;border:1px solid #c5cad3;background:#fff;cursor:pointer}';
  document.head.appendChild(st);
  function showLogin() { el().hidden = false; var w = document.getElementById('appwait'); if (w) w.remove(); }
  function hideLogin() { var d = document.getElementById('applogin'); if (d) d.hidden = true; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
})();
