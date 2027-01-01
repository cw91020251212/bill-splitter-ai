(function () {
  'use strict';

  var TAX_NOTE = '本例按個人餐點小計比例分攤稅額，屬示範算法；實際以工具設定為準。';
  var JSON_REPLY = [
    '{',
    '"items":[',
    '{"name":"炸雞","original":"唐揚げ","price":1200,"total":1200},',
    '{"name":"壽司拼盤","original":"寿司盛り合わせ","price":2400,"total":2400},',
    '{"name":"串燒","original":"串焼き","price":1800,"total":1800},',
    '{"name":"拉麵","original":"ラーメン","price":1000,"total":1000},',
    '{"name":"梅酒","original":"梅酒","price":600,"total":600},',
    '{"name":"茶","original":"お茶","price":400,"total":400}',
    '],',
    '"adjustments":[{"label":"消費稅（10%）","kind":"tax","amount":740}],',
    '"currency":"JPY",',
    '"receiptTotal":8140',
    '}'
  ].join('\n');

  function shot(file, circle) {
    return { kind: 'shot', file: file, circle: circle || null };
  }

  var panels = [
    { n: 1, section: '開場', title: '大阪居酒屋的一餐', view: { kind: 'scene', scene: 'open' }, voice: '大阪旅行最後一晚，四個朋友食完飯，準備埋單。', line: '阿美：我先畀住錢，之後再按大家食過嘅分。' },
    { n: 2, section: '開場', title: '侍應遞上日文收據', view: { kind: 'scene', scene: 'receipt' }, voice: '侍應遞嚟日文收據，阿美睇到總額，但未必認得每一項。', line: '侍應：ありがとうございます。阿美：我先埋單。' },
    { n: 3, section: '開場', title: '阿美替全桌先付款', view: { kind: 'scene', scene: 'pay' }, voice: '今次由阿美先替全桌找數，之後再按每個人食過嘅菜分返。', line: '阿美：我先用卡找數，等陣大家按自己食過嘅分。' },
    { n: 4, section: '開場', title: '拍清整張收據', view: { kind: 'scene', scene: 'photo' }, voice: '付款後先影清楚張收據，總額同每一行都要入鏡。', line: '阿美：影清楚啲，等陣先易核對。' },
    { n: 5, section: '1 睇單', title: '開啟工具的「1 睇單」', op: 1, view: shot('step1-home', 'step1-home'), voice: '打開工具後先去「1 睇單」。頁面有其他選項，今次只示範 Gemini。', line: 'Gemini 即 Google AI 的人工智能工具。', note: '現行步驟列是「1 睇單、2 認帳、3 運算、4 結果」。頁面標題是「讀單據」。' },
    { n: 6, section: '1 睇單', title: '選擇「用 Gemini 讀收據」', op: 2, view: shot('gemini-card', 'gemini-card'), voice: '今次揀「用 Gemini 讀收據」，亦即用 Google AI 幫手翻譯。', line: '阿美：我跟住呢個選項做。' },
    { n: 7, section: '1 睇單', title: '開始使用 Gemini', op: 3, view: shot('gemini-start', 'gemini-start'), voice: '卡片展開後，再按「開始用 Gemini 讀收據」。', line: '跟畫面上現行的按鈕名稱操作。', note: '這個按鈕會複製提示詞，並打開工具內的 Gemini 引導。引導次序是先貼提示詞，再加相片，再送出。' },
    { n: 8, section: '1 睇單', title: '複製收據辨認提示詞', op: 4, view: shot('copy-prompt', 'copy-prompt'), voice: '先複製工具準備好嘅收據辨認提示詞。', line: '阿美：複製好，先去 Google AI。', note: '現行提示詞是工具內的完整繁中提示，要求稅費放在 adjustments，不是分鏡稿裡的短 JSON。' },
    { n: 9, section: '1 睇單', title: '打開 Gemini 的附加相片功能', op: 5, view: { kind: 'mock', mock: 'attach' }, voice: '打開 Gemini 後，先按附加相片的按鈕。', line: '阿美：打開相簿先。', note: '呢格係外部 Gemini 示意，不是分帳管家畫面。工具引導寫先貼提示詞；本教學仍按分鏡把附加相片分開示範。' },
    { n: 10, section: '1 睇單', title: '從相簿選擇收據照片', op: 6, view: { kind: 'mock', mock: 'picker' }, voice: '再喺相簿揀返啱啱影嘅收據相，確認附加。', line: '相片選好，下一格先貼提示詞。' },
    { n: 11, section: '1 睇單', title: '貼上剛才複製的提示詞', op: 7, view: { kind: 'mock', mock: 'paste' }, voice: '再貼返提示詞，叫 Gemini 照收據翻譯，金額唔好估。', line: '阿美：睇唔清就標示睇唔清，唔好靠估。' },
    { n: 12, section: '1 睇單', title: '送出收據與提示詞', op: 8, view: { kind: 'mock', mock: 'send' }, voice: '相片同提示詞都放好，按送出，等 Gemini 辨認。', line: '阿美：送出。' },
    { n: 13, section: '1 睇單', title: '檢查 Gemini 回傳的 JSON', op: 9, view: { kind: 'mock', mock: 'json' }, voice: '先核對餐點同稅額；Gemini 只負責讀單，分帳仍要由大家確認。', line: '數字要對返收據，唔啱就先修正。' },
    { n: 14, section: '1 睇單', title: '全選完整 JSON 程式碼', op: 10, view: { kind: 'mock', mock: 'select' }, voice: '先長按程式碼，再揀「全選」，確保由開頭到結尾全部反白。', line: '阿美：全段都選中先好。', note: '現行工具引導亦寫：可按 Gemini 回覆的複製圖示，一次複製完整回答。' },
    { n: 15, section: '1 睇單', title: '複製已選取的 JSON 程式碼', op: 11, view: { kind: 'mock', mock: 'copy' }, voice: '全選好之後，下一步先按「複製」。', line: '阿美：而家複製，之後返工具貼上。' },
    { n: 16, section: '1 睇單', title: '返回分帳工具並貼上完整回答', op: 12, view: shot('pasted', 'pasted'), voice: '返去分帳工具，將完整回答貼入「已從 Gemini 返回？請在此貼上完整回答。」欄位。', line: '貼完整 JSON，之後工具先可以整理項目。' },
    { n: 17, section: '1 睇單', title: '按「整理這段文字」', op: 13, view: shot('process-text', 'process-text'), voice: '貼好之後按「整理這段文字」，將回答轉成收據項目。', line: '阿美：整理好再核對一次。' },
    { n: 18, section: '1 睇單', title: '核對餐點小計、稅額與總額', view: shot('imported-review', null), voice: '讀單完成，餐點小計、稅額同總額都核對啱，先開始認帳。', line: '阿美：總額係 ¥8,140，對得上。', note: '不加紅圈。教學用虛構收據：餐點小計 ¥7,400，消費稅 ¥740，總額 ¥8,140。匯入後工具會直接進入第 2 步，畫面標題是「核對單據」，總額顯示「6項 · ¥8140」。' },
    { n: 19, section: '2 認帳', title: '進入核對步驟', op: 14, view: shot('step2-nav', 'step2-nav'), voice: '下一步去核對頁，先睇清楚收據入面有咩菜。', line: '阿美：而家逐個人認返自己食過嘅。', note: 'Gemini 匯入後，現行標題是「核對單據」。步驟列寫「2 認帳」。「核對項目」是未讀收據圖片時的標題。' },
    { n: 20, section: '2 認帳', title: '確認六項菜名和價錢', view: shot('item-list', null), voice: '六款食物同價錢先確認好，消費稅係另一行。', line: '每人之後只認自己食過的餐點。', note: '不加紅圈。炸雞 ¥1,200、壽司拼盤 ¥2,400、串燒 ¥1,800、拉麵 ¥1,000、梅酒 ¥600、茶 ¥400。稅額見稅費欄。' },
    { n: 21, section: '2 認帳', title: '開啟「分享認帳」', op: 15, view: shot('share-entry', 'share-entry'), voice: '確認項目後，按工具現有嘅「分享認帳」功能。', line: '阿美：我發連結畀大家，各自填自己食過嘅。' },
    { n: 22, section: '2 認帳', title: '複製認帳連結', op: 16, view: shot('copy-link', 'copy-link'), voice: '按「複製連結」，準備傳畀同行朋友。', line: '阿美：條連結複製好啦。', note: '這張截圖停在按下之前。建立連結會寫入正式分享服務，教學擷取沒有建立真連結。' },
    { n: 23, section: '2 認帳', title: '在朋友群組貼上認帳連結', op: 17, view: { kind: 'mock', mock: 'chat-paste' }, voice: '開啟朋友群組，先將認帳連結貼入訊息框。', line: '阿美：連結貼好先。' },
    { n: 24, section: '2 認帳', title: '傳送認帳連結給三位朋友', op: 18, view: { kind: 'mock', mock: 'chat-send' }, voice: '確認訊息無誤，再按傳送畀另外三位朋友。', line: '阿美：大家收到後，各自填返自己食過嘅。' },
    { n: 25, section: '2 認帳', title: '阿美填寫認帳姓名', op: 19, view: shot('claim-mei-name', 'claim-mei-name'), voice: '先喺姓名欄輸入阿美。', line: '阿美：我先填自己個名。', note: '現行姓名欄是「你的姓名」。這張認帳表只帶項目資料，未連接正式分享工作階段。' },
    { n: 26, section: '2 認帳', title: '阿美選擇炸雞', op: 20, view: shot('claim-mei-dish1', 'claim-mei-dish1'), voice: '阿美第一樣揀炸雞。', line: '阿美：我食過炸雞。', note: '現行認帳表沒有勾選格。這張收據沒有單位，畫面會提示「請選共享。」食過的項目按「共享」，份數留空即平分；沒吃的按「冇叫」。' },
    { n: 27, section: '2 認帳', title: '阿美選擇壽司拼盤', op: 21, view: shot('claim-mei-dish2', 'claim-mei-dish2'), voice: '再獨立選擇壽司拼盤。', line: '阿美：我食過壽司拼盤。' },
    { n: 28, section: '2 認帳', title: '阿美選擇拉麵', op: 22, view: shot('claim-mei-dish3', 'claim-mei-dish3'), voice: '再獨立選擇拉麵。', line: '阿美：我食過拉麵。' },
    { n: 29, section: '2 認帳', title: '阿美交返認帳', op: 23, view: shot('claim-mei-submit', 'claim-mei-submit'), voice: '核對炸雞、壽司拼盤、拉麵無錯，阿美交返自己嗰份。', line: '阿美：交返我自己嗰份。', note: '現行按鈕是「交返發起人」。這張收據沒有單位，食過的項目按「共享」，沒吃的按「冇叫」。這條教學連結沒有保護工作階段，按鈕會保持未能交返。' },
    { n: 30, section: '2 認帳', title: '阿朗填寫認帳姓名', op: 24, view: shot('claim-long-name', 'claim-long-name'), voice: '先喺姓名欄輸入阿朗。', line: '阿朗：我先填自己個名。' },
    { n: 31, section: '2 認帳', title: '阿朗選擇炸雞', op: 25, view: shot('claim-long-dish1', 'claim-long-dish1'), voice: '阿朗第一樣揀炸雞。', line: '阿朗：我食過炸雞。' },
    { n: 32, section: '2 認帳', title: '阿朗選擇壽司拼盤', op: 26, view: shot('claim-long-dish2', 'claim-long-dish2'), voice: '再獨立選擇壽司拼盤。', line: '阿朗：我食過壽司拼盤。' },
    { n: 33, section: '2 認帳', title: '阿朗選擇串燒', op: 27, view: shot('claim-long-dish3', 'claim-long-dish3'), voice: '再獨立選擇串燒。', line: '阿朗：我食過串燒。' },
    { n: 34, section: '2 認帳', title: '阿朗交返認帳', op: 28, view: shot('claim-long-submit', 'claim-long-submit'), voice: '核對炸雞、壽司拼盤、串燒無錯，阿朗交返自己嗰份。', line: '阿朗：交返我自己嗰份。' },
    { n: 35, section: '2 認帳', title: '阿晴填寫認帳姓名', op: 29, view: shot('claim-qing-name', 'claim-qing-name'), voice: '先喺姓名欄輸入阿晴。', line: '阿晴：我先填自己個名。' },
    { n: 36, section: '2 認帳', title: '阿晴選擇炸雞', op: 30, view: shot('claim-qing-dish1', 'claim-qing-dish1'), voice: '阿晴第一樣揀炸雞。', line: '阿晴：我食過炸雞。' },
    { n: 37, section: '2 認帳', title: '阿晴選擇壽司拼盤', op: 31, view: shot('claim-qing-dish2', 'claim-qing-dish2'), voice: '再獨立選擇壽司拼盤。', line: '阿晴：我食過壽司拼盤。' },
    { n: 38, section: '2 認帳', title: '阿晴選擇梅酒', op: 32, view: shot('claim-qing-dish3', 'claim-qing-dish3'), voice: '再獨立選擇梅酒。', line: '阿晴：我食過梅酒。' },
    { n: 39, section: '2 認帳', title: '阿晴交返認帳', op: 33, view: shot('claim-qing-submit', 'claim-qing-submit'), voice: '核對炸雞、壽司拼盤、梅酒無錯，阿晴交返自己嗰份。', line: '阿晴：交返我自己嗰份。' },
    { n: 40, section: '2 認帳', title: '阿俊填寫認帳姓名', op: 34, view: shot('claim-jun-name', 'claim-jun-name'), voice: '先喺姓名欄輸入阿俊。', line: '阿俊：我先填自己個名。' },
    { n: 41, section: '2 認帳', title: '阿俊選擇壽司拼盤', op: 35, view: shot('claim-jun-dish1', 'claim-jun-dish1'), voice: '阿俊第一樣揀壽司拼盤。', line: '阿俊：我食過壽司拼盤。' },
    { n: 42, section: '2 認帳', title: '阿俊選擇串燒', op: 36, view: shot('claim-jun-dish2', 'claim-jun-dish2'), voice: '再獨立選擇串燒。', line: '阿俊：我食過串燒。' },
    { n: 43, section: '2 認帳', title: '阿俊選擇茶', op: 37, view: shot('claim-jun-dish3', 'claim-jun-dish3'), voice: '再獨立選擇茶。', line: '阿俊：我食過茶。' },
    { n: 44, section: '2 認帳', title: '阿俊交返認帳', op: 38, view: shot('claim-jun-submit', 'claim-jun-submit'), voice: '核對壽司拼盤、串燒、茶無錯，阿俊交返自己嗰份。', line: '阿俊：交返我自己嗰份。' },
    { n: 45, section: '2 認帳', title: '檢查「認帳回覆」', view: shot('replies-filled', null), voice: '四個人都交返後，阿美檢查「認帳回覆」，逐個核對姓名同餐點。', line: '阿美：四份都收齊，先確認內容。', note: '不加紅圈。這次擷取用了「手動輸入認帳」，所以回覆顯示在本機欄位。正式分享時，回覆會回到「認帳回覆」。這張收據沒有單位，食過的項目寫「共享」，沒吃的寫「冇叫」。只有一人共享時，該人承擔全額。' },
    { n: 46, section: '2 認帳', title: '需要更新時按「重新接收」', op: 39, view: shot('refresh-claims', 'refresh-claims'), voice: '如果未見最新回覆，先按「重新接收」再核對。', line: '資料已更新就不用重按。', note: '未建立認帳連結前，「重新接收」是停用的。建立連結並收到回覆後才可按。改用「手動輸入認帳」後，這個按鈕會收起。' },
    { n: 47, section: '3 運算', title: '在「設定」填寫墊支人', op: 40, view: shot('settings-payer', 'settings-payer'), voice: '去「設定」，先喺必填欄位填返墊支人阿美。', line: '呢度填實際先付款嗰位。', note: '現行標籤是「墊支人」，未填時旁邊有「必填」，提示是「輸入姓名」。步驟列寫「3 運算」。' },
    { n: 48, section: '3 運算', title: '選擇單據原幣為日元', op: 41, view: shot('settings-source', 'settings-source'), voice: '原收據係日圓，所以「單據原幣」揀日元。', line: '阿美：原單用 JPY。', note: '現行選項文字是「日元 (JPY)」。' },
    { n: 49, section: '3 運算', title: '選擇結算貨幣為日元', op: 42, view: shot('settings-settlement', 'settings-settlement'), voice: '今次大家都用日圓結算，所以結算貨幣亦選日元。', line: '原幣同結算貨幣係兩個欄位。', note: '「結算貨幣」是按鈕組，不是下拉選單。' },
    { n: 50, section: '3 運算', title: '選擇按消費比例分攤', op: 43, view: shot('settings-tax', 'settings-tax'), voice: '餐點已按每道菜的食用人數拆分；本例稅額再按個人消費比例分攤。', line: '稅額做法屬本分鏡示範，實際以工具設定為準。' },
    { n: 51, section: '3 運算', title: '按下「計算」', op: 44, view: shot('settings-calculate', 'settings-calculate'), voice: '設定確認好，按「計算」開始分帳。', line: '阿美：計好之後再核對總額。' },
    { n: 52, section: '4 結果', title: '先看每道菜如何拆分', view: { kind: 'card', card: 'split' }, voice: '每道菜按實際食過的人數平分，不是四個人一律同價。', line: '每人只分擔自己認帳的餐點。' },
    { n: 53, section: '4 結果', title: '交代示範稅額算法', view: { kind: 'card', card: 'tax' }, voice: '本例按個人餐點小計比例分攤稅額，屬示範算法；實際以工具設定為準。', line: '四份稅額加起來仍然係 ¥740。', note: '不加紅圈。' },
    { n: 54, section: '4 結果', title: '核對四人金額與收據總額', view: shot('results', null), voice: '先核對四個人加埋係咪等於收據總額；今次正正係 ¥8,140。', line: '阿美：總數對得上。', note: '不加紅圈。本機用同一張虛構收據計算，結果是阿美 ¥2200、阿朗 ¥2090、阿晴 ¥1760、阿俊 ¥2090。阿美標示「墊支」。' },
    { n: 55, section: '4 結果', title: '阿美的分擔和代墊款項', view: { kind: 'card', card: 'mei' }, voice: '阿美自己食嗰份係 ¥2,200；另外三位朋友合共轉返 ¥5,940。', line: '阿美：我自己嗰份同朋友要轉返嘅數，要分開睇。', note: '不加紅圈。後製示意／非原工具通知畫面。' },
    { n: 56, section: '4 結果', title: '阿朗的個人金額', view: { kind: 'card', card: 'long' }, voice: '阿朗應付 ¥2,090，轉畀先墊付嘅阿美。', line: '阿朗：我嗰份係 ¥2,090。', note: '不加紅圈。後製示意／非原工具通知畫面。' },
    { n: 57, section: '4 結果', title: '阿晴的個人金額', view: { kind: 'card', card: 'qing' }, voice: '阿晴應付 ¥1,760，亦係轉畀阿美。', line: '阿晴：金額清楚，唔會計錯人。', note: '不加紅圈。後製示意／非原工具通知畫面。' },
    { n: 58, section: '4 結果', title: '阿俊的個人金額', view: { kind: 'card', card: 'jun' }, voice: '阿俊應付 ¥2,090，三位朋友各自的金額都列清楚。', line: '阿俊：我嗰份都收到。', note: '不加紅圈。後製示意／非原工具通知畫面。' },
    { n: 59, section: '4 結果', title: '四人核對完成，繼續旅程', view: { kind: 'scene', scene: 'close' }, voice: '大家核對好自己食過嘅嘢同金額，分帳清楚，旅程繼續。', line: '四人：好啦，繼續行程！', note: '綠色勾號只是結尾示意，不代表工具已經代為轉帳。' }
  ];

  var boxes = {};
  var index = 0;
  var stage = document.getElementById('stage');
  var prev = document.getElementById('prev');
  var next = document.getElementById('next');

  function pad(n) { return String(n).padStart(2, '0'); }

  function ring(box) {
    if (!box) return '';
    var padX = Math.max(1.2, box.w * 0.04);
    var padY = Math.max(0.8, box.h * 0.18);
    return '<span class="ring" style="left:' + (box.x - padX) + '%;top:' + (box.y - padY) + '%;width:' + (box.w + padX * 2) + '%;height:' + (box.h + padY * 2) + '%"></span>';
  }

  function people() {
    return '<div class="table"><div class="person mei"><i></i>阿美<br><small>白T·黑銀包</small></div><div class="person long"><i></i>阿朗<br><small>藍捲袖</small></div><div class="person qing"><i></i>阿晴<br><small>橄欖綠V領</small></div><div class="person jun"><i></i>阿俊<br><small>黑框眼鏡</small></div></div>';
  }

  function sceneHtml(name) {
    if (name === 'open') return '<div class="scene"><h3>大阪旅行 · 居酒屋 · 四位朋友</h3><p>教學示意畫面。四人圍坐同一張木枱，枱上有餐後碟和收據。</p>' + people() + '</div>';
    if (name === 'receipt') return '<div class="scene"><h3>教學用虛構日文收據</h3><p>侍應由右側遞上收據。收據只作示意，菜名以後製清單為準。</p><div class="receipt-paper"><strong>居酒屋收據</strong><p>品名保持不可讀</p><p>合計區域留在紙上</p></div></div>';
    if (name === 'pay') return '<div class="scene"><h3>阿美先墊付 ¥8,140</h3><p>只有阿美付款。三位朋友不拿卡。</p><div class="pay-card">黑色銀包 · 一張普通卡<br>無銀行標誌</div></div>';
    if (name === 'photo') return '<div class="scene"><h3>收據四角入鏡 · 字要清楚</h3><p>由正上方拍完整張收據，不反光、不裁走底部。</p><div class="camera">手機取景框<br>四角同總額都要入鏡</div></div>';
    return '<div class="scene"><h3>四人分帳核對完成</h3><p>朋友轉回合計 ¥5,940<br>阿美最後分擔 ¥2,200</p>' + people() + '<p style="margin-top:16px">✓ 阿朗　✓ 阿晴　✓ 阿俊　後製示意，不是工具轉帳畫面</p></div>';
  }

  function marked(html, block) {
    return '<span class="ring-target' + (block ? ' block' : '') + '">' + html + '<span class="ring"></span></span>';
  }

  function mockHtml(name) {
    if (name === 'attach') return '<div class="mock"><h3>Gemini（Google AI）</h3><p class="muted">示意畫面，不是品牌截圖。</p><div class="composer">問 Gemini ' + marked('<span class="pick">＋</span>') + '</div></div>';
    if (name === 'picker') return '<div class="mock"><h3>相片選擇器</h3>' + marked('<span class="picker-stack"><span class="thumb">日本餐廳<br>收據照片</span><span class="pick">選取並附加</span></span>') + '</div>';
    if (name === 'paste') return '<div class="mock"><h3>貼上提示詞</h3><div class="thumb">收據</div>' + marked('<span class="composer">請辨認附上的收據，翻譯成繁體中文，稅費不要放進餐點清單。照單抄錄，不要估算，也不要在這裡分帳。</span>', true) + '</div>';
    if (name === 'send') return '<div class="mock"><h3>收據照片＋完整提示詞</h3><div class="composer">提示詞已貼上，收據已附加。</div>' + marked('<span class="send">送出</span>') + '</div>';
    if (name === 'json') return '<div class="mock"><h3>先核對回覆</h3>' + marked('<span class="bubble">' + JSON_REPLY + '</span>', true) + '<p>餐點小計 ¥7,400 · 消費稅 ¥740 · 總額 ¥8,140</p></div>';
    if (name === 'select') return '<div class="mock"><h3>全選</h3><div class="bubble selected">' + JSON_REPLY + '</div>' + marked('<span class="pick">全選</span>') + '</div>';
    if (name === 'copy') return '<div class="mock"><h3>複製</h3><div class="bubble selected">' + JSON_REPLY + '</div>' + marked('<span class="pick">複製</span>') + '</div>';
    if (name === 'chat-paste') return '<div class="mock"><h3>大阪晚餐</h3><p class="muted">一般群組示意，沒有通訊品牌。</p>' + marked('<span class="composer">認帳連結已貼上，尚未傳送。</span>', true) + '</div>';
    return '<div class="mock"><h3>大阪晚餐</h3><div class="composer">認帳連結</div>' + marked('<span class="send">傳送</span>') + '<p>收件人：阿朗、阿晴、阿俊</p></div>';
  }

  function cardHtml(name) {
    var stamp = '<span class="stamp">後製示意／非原工具通知畫面</span>';
    if (name === 'split') return '<div class="card"><h3>每道菜按食用人數拆分</h3><ul><li>炸雞 ¥1,200 ÷ 3 = ¥400／人</li><li>壽司 ¥2,400 ÷ 4 = ¥600／人</li><li>串燒 ¥1,800 ÷ 2 = ¥900／人</li><li>拉麵、梅酒、茶各由一人承擔</li></ul></div>';
    if (name === 'tax') return '<div class="card"><h3>示範稅額</h3><ul><li>阿美：餐點 ¥2,000＋稅 ¥200</li><li>阿朗：餐點 ¥1,900＋稅 ¥190</li><li>阿晴：餐點 ¥1,600＋稅 ¥160</li><li>阿俊：餐點 ¥1,900＋稅 ¥190</li></ul><p class="warn">示範算法，實際以工具設定為準</p><p>' + TAX_NOTE + '</p></div>';
    if (name === 'mei') return '<div class="card">' + stamp + '<h3>阿美</h3><ul><li>自己分擔 ¥2,200</li><li>已墊付 ¥8,140</li><li>朋友應轉回合計 ¥5,940</li></ul></div>';
    if (name === 'long') return '<div class="card">' + stamp + '<h3>阿朗</h3><ul><li>應付 ¥2,090</li><li>轉給：阿美</li></ul></div>';
    if (name === 'qing') return '<div class="card">' + stamp + '<h3>阿晴</h3><ul><li>應付 ¥1,760</li><li>轉給：阿美</li></ul></div>';
    return '<div class="card">' + stamp + '<h3>阿俊</h3><ul><li>應付 ¥2,090</li><li>轉給：阿美</li></ul></div>';
  }

  function renderView(panel) {
    var view = panel.view;
    if (view.kind === 'shot') {
      var box = view.circle ? boxes[view.circle] : null;
      return '<div class="phone"><img src="./shots/' + view.file + '.jpg" alt="' + panel.title + '">' + ring(box) + (panel.op ? '<span class="badge">操作 ' + pad(panel.op) + '</span>' : '') + '</div>';
    }
    if (view.kind === 'scene') return sceneHtml(view.scene);
    if (view.kind === 'mock') return mockHtml(view.mock) + (panel.op ? '<span class="badge">操作 ' + pad(panel.op) + '</span>' : '');
    return cardHtml(view.card);
  }

  function show(nextIndex) {
    index = Math.max(0, Math.min(panels.length - 1, nextIndex));
    var panel = panels[index];
    stage.innerHTML = renderView(panel);
    document.getElementById('kicker').textContent = pad(panel.n) + ' · ' + panel.section + (panel.op ? ' · 操作 ' + pad(panel.op) : ' · 不加紅圈');
    document.getElementById('title').textContent = panel.title;
    document.getElementById('voice').textContent = '旁白：' + panel.voice;
    document.getElementById('line').textContent = panel.line;
    var note = document.getElementById('note');
    note.hidden = !panel.note;
    note.textContent = panel.note || '';
    document.getElementById('progress').textContent = pad(panel.n) + ' / 59';
    prev.disabled = index === 0;
    next.disabled = index === panels.length - 1;
    if (location.hash !== '#' + panel.n) history.replaceState(null, '', '#' + panel.n);
  }

  function start() {
    var fromHash = Number(String(location.hash || '').replace('#', ''));
    show(fromHash >= 1 && fromHash <= 59 ? fromHash - 1 : 0);
  }

  prev.addEventListener('click', function () { show(index - 1); });
  next.addEventListener('click', function () { show(index + 1); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowRight') show(index + 1);
    if (event.key === 'ArrowLeft') show(index - 1);
  });
  window.addEventListener('hashchange', start);

  window.JapanTripStory = { panels: panels, taxNote: TAX_NOTE };

  fetch('./shots/boxes.json').then(function (res) { return res.json(); }).then(function (data) {
    boxes = data || {};
    start();
  }).catch(function () { start(); });
})();
