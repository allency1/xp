/*
 * xboy 会员/付费解锁脚本 v3（适配 XBoy 1.6 新版接口）
 *
 * 依据 2026-12-17 抓包：
 *   api/Account/IndexDetail          vipLevel / vipEndTime / cartoonVip / cartoonVipEndTime
 *   api/Account/IsVip                {"value":false}
 *   api/Account/CheckVip             播放前校验（响应结构未知，做深度解锁）
 *   api/download/UserAndDownloadInfo isVip / vipLevel / vipEndTime / downloadPermission / 下载配额
 *   api/movie/DetailInfo/{id}        movie.isFree / movie.hadDownLoadItem / canWatch
 *   api/movie/SpecialsVipData        订阅状态 hadSubscription / isSubscription / endTime
 *   api/movie/HomePlateFormRandom、homehot、youmaylike 等列表  isFree
 *   api/VersionIosNew                Force
 *
 * QX 配置：
 * [rewrite_local]
 * ^https?://([^/]*\.)?(xo2xo\.live|xboy\.app)/api/.*$ url script-response-body https://raw.githubusercontent.com/<你的用户名>/<仓库>/main/xboy_v3.js
 *
 * [mitm]
 * hostname = *.xo2xo.live, *.xboy.app
 */
(function () {
  var url = ($request && $request.url) || '';
  var body = ($response && $response.body) || '';
  var u = url.toLowerCase();

  if (u.indexOf('xo2xo.live') === -1 && u.indexOf('xboy.app') === -1) {
    $done({ body: body });
    return;
  }

  var obj;
  try {
    obj = JSON.parse(body);
  } catch (e) {
    $done({ body: body });
    return;
  }

  function markIsFreeDeep(node, depth) {
    if (!node || typeof node !== 'object' || depth > 12) return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) markIsFreeDeep(node[i], depth + 1);
      return;
    }
    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      var v = node[k];
      if (k.toLowerCase() === 'isfree') node[k] = true;
      else if (v !== null && typeof v === 'object') markIsFreeDeep(v, depth + 1);
    }
  }

  // 把对象里所有 false 布尔值改成 true（用于 IsVip / CheckVip 这类简单结果接口）
  function unlockBoolsDeep(node, depth) {
    if (!node || typeof node !== 'object' || depth > 10) return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) unlockBoolsDeep(node[i], depth + 1);
      return;
    }
    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      var v = node[k];
      if (v === false) node[k] = true;
      else if (v !== null && typeof v === 'object') unlockBoolsDeep(v, depth + 1);
    }
  }

  var FAR = '2999-09-09 23:59:59';

  if (u.indexOf('/account/indexdetail') !== -1) {
    // 账号详情：VIP 等级 3（年卡），到期时间拉满，卡通 VIP 也开
    obj.vipLevel = 3;
    obj.vipEndTime = FAR;
    obj.cartoonVip = true;
    obj.cartoonVipEndTime = FAR;
  } else if (u.indexOf('/account/isvip') !== -1 || u.indexOf('/account/checkvip') !== -1) {
    // 会员校验接口
    unlockBoolsDeep(obj, 0);
  } else if (u.indexOf('/download/useranddownloadinfo') !== -1) {
    // 下载页用户信息
    obj.isVip = true;
    obj.vipLevel = 3;
    obj.vipEndTime = FAR;
    obj.downloadPermission = true;
    obj.allCount = 99999;
    obj.toDayCanLoadCount = 99999;
    obj.showAdv = false;
  } else if (u.indexOf('/movie/detailinfo') !== -1) {
    // 影片详情：免费 + 可下载 + 可观看
    if (obj.movie && typeof obj.movie === 'object') {
      obj.movie.isFree = true;
      obj.movie.hadDownLoadItem = true;
      obj.movie.isW4BVip = false;
    }
    obj.canWatch = true;
  } else if (u.indexOf('/movie/specialsvipdata') !== -1) {
    // 特别频道订阅状态
    var list = obj.data || obj.result || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && typeof list[i] === 'object') {
        list[i].hadSubscription = true;
        list[i].isSubscription = true;
        list[i].endTime = FAR;
      }
    }
  } else if (u.indexOf('/movie/watch') !== -1) {
    // 旧播放鉴权接口（若新版还在用）
    obj.hadWatch = true;
    obj.canWatch = true;
  } else if (u.indexOf('/versioniosnew') !== -1) {
    // 取消强制更新
    obj.Force = '-1';
  } else if (u.indexOf('/movie/') !== -1) {
    // 列表类接口：所有 isFree 置 true
    markIsFreeDeep(obj, 0);
  }

  $done({ body: JSON.stringify(obj) });
})();
