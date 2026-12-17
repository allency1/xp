/*
 * xboy 抓包辅助脚本（只记录，不改响应）
 * 用途：新版 App 接口变了，先用它把真实请求 URL 和响应 JSON 打到 Quantumult X 日志
 *
 * [rewrite_local]
 * ^https?://([^/]*\.)?(xo2xo\.live|xboy\.app)/.*$ url script-response-body https://raw.githubusercontent.com/<你的仓库>/xboy_capture.js
 *
 * [mitm]
 * hostname = *.xo2xo.live, *.xboy.app
 *
 * 抓到日志后，把 [xboy-capture] 行发我，我按新版字段更新 xboy_v2.js
 */
(function () {
  var url = ($request && $request.url) || '';
  var body = ($response && $response.body) || '';
  console.log('[xboy-capture] URL: ' + url);
  console.log('[xboy-capture] BODY: ' + String(body).slice(0, 4000));
  $done({ body: body });
})();
