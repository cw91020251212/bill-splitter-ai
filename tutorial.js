(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.React) return;

  var React = window.React;
  var h = React.createElement;
  var useState = React.useState;
  var useRef = React.useRef;
  var useEffect = React.useEffect;
  var useLayoutEffect = React.useLayoutEffect;
  var STEP_IMAGES = [
    [
      { name: 'receipt', alt: ['第一步：選擇讀取單據的方法', 'Step 1: choose a receipt-reading method'], caption: ['Gemini、相片辨識或手動輸入', 'Gemini, photo recognition or manual entry'] }
    ],
    [
      { name: 'items', alt: ['第二步：核對項目、稅費及折扣', 'Step 2: review items, fees and discount'], caption: ['逐項檢查和修正資料', 'Check and correct each item'] },
      { name: 'claims', alt: ['第二步：分享認帳連結或手動輸入回覆', 'Step 2: share a claim link or enter replies manually'], caption: ['分享認帳，或手動輸入朋友回覆', 'Share a claim link or enter replies manually'] }
    ],
    [
      { name: 'split', alt: ['第三步：設定墊支人及貨幣', 'Step 3: set the payer and currencies'], caption: ['選墊支人、原幣及結算幣', 'Choose the payer, bill currency and settlement currency'] },
      { name: 'payments', alt: ['第三步：選收款方式及附加費分攤方法', 'Step 3: choose payment and added-fee split methods'], caption: ['按消費比例或平均分攤附加費', 'Split added fees by spending or equally'] }
    ],
    [
      { name: 'results', alt: ['第四步：檢查分帳總額和各人應付', 'Step 4: review the total and each person’s amount due'], caption: ['確認總額和每人應付金額', 'Review the total and each person’s amount due'] },
      { name: 'report-options', alt: ['第四步：首選網頁結果，簡版和詳細版為後備', 'Step 4: web results first, summary and detail as backups'], caption: ['共用認帳連結；需要時展開文字後備', 'Use the claim link; expand text backups when needed'] }
    ]
  ];
  var STEPS = [
    {
      key: 'receipt',
      title: ['讀單據', 'Read the receipt'],
      copy: [
        '主方法：把提示詞和收據貼到 Gemini，毋須 API Key。亦可選相片辨識（要 API Key，最多 5 張）或手動輸入。',
        'Main method: paste the prompt and receipt into Gemini—no API key needed. You can also use photo recognition (API key required, up to 5 photos) or enter items manually.'
      ]
    },
    {
      key: 'review-claims',
      title: ['核對項目與認帳', 'Check items and claims'],
      copy: [
        '逐項核對名稱、單價和數量；數量未知可留空。填稅／服務費金額和整單折扣，再分享認帳連結或手動輸入朋友回覆。上方按鈕只捲到認帳區；頁底「下一步」才進入第 3 步。',
        'Check item names, prices and quantities; leave an unknown quantity blank. Enter the tax/service-fee amount and bill-wide discount, then share a claim link or enter friends’ replies manually. The upper button only scrolls to claims; the bottom Next button goes to Step 3.'
      ]
    },
    {
      key: 'calculate',
      title: ['設定及計算', 'Set up and calculate'],
      copy: [
        '輸入墊支人，選原幣／結算幣和收款方式。附加費可按消費比例或由所有人平均分攤；核對認帳後按「計算」。',
        'Enter the payer (the person who paid first), choose the bill and settlement currencies and a payment method. Split added fees in proportion to spending or equally among everyone; check the claims, then tap Calculate.'
      ]
    },
    {
      key: 'results',
      title: ['查看及分享結果', 'Review and share results'],
      copy: [
        '網頁結果是首選，與認帳共用同一條連結；持有連結的人可查看帳單及收據。簡版／詳細版是後備；亦可儲存紀錄或開始新單。',
        'The web result is preferred and shares the same link as claims; anyone with the link can view the bill and receipts. Summary and detailed text are backups. You can also save the record or start a new bill.'
      ]
    }
  ];
  var FOCUSABLE = 'button:not([disabled])';

  function BillTutorial(props) {
    var english = String(props.language || 'zh-HK').toLowerCase().indexOf('en') === 0;
    var pair = useState(0);
    var index = pair[0];
    var setIndex = pair[1];
    var dialogRef = useRef(null);
    var bodyRef = useRef(null);
    var nextRef = useRef(null);
    var closeRef = useRef(props.onClose);
    var step = STEPS[index];
    closeRef.current = props.onClose;

    useLayoutEffect(function () {
      if (nextRef.current) nextRef.current.focus({ preventScroll: true });
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
    }, [index]);

    useEffect(function () {
      function onKeyDown(event) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeRef.current();
          return;
        }
        if (event.key !== 'Tab' || !dialogRef.current) return;
        var controls = Array.prototype.slice.call(dialogRef.current.querySelectorAll(FOCUSABLE));
        if (!controls.length) return;
        var first = controls[0];
        var last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
      document.addEventListener('keydown', onKeyDown, true);
      return function () { document.removeEventListener('keydown', onKeyDown, true); };
    }, []);

    function close() { if (closeRef.current) closeRef.current(); }
    function move(delta) { setIndex(function (current) { return Math.max(0, Math.min(STEPS.length - 1, current + delta)); }); }
    var suffix = english ? 'en' : 'zh';

    return h('div', { className: 'bt-overlay', 'data-testid': 'interactive-tutorial' },
      h('section', {
        className: 'bt-dialog',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'bt-title',
        'aria-describedby': 'bt-copy',
        'data-testid': 'tutorial-dialog',
        'data-step': String(index + 1),
        'data-stage': step.key,
        ref: dialogRef
      },
        h('header', { className: 'bt-header' },
          h('div', { className: 'bt-header-label' }, english ? 'Interactive guide' : '互動教學'),
          h('span', { className: 'bt-count', 'data-testid': 'tutorial-step-count', 'aria-live': 'polite' }, (index + 1) + ' / ' + STEPS.length),
          h('div', { className: 'bt-progress', role: 'progressbar', 'aria-label': english ? 'Tutorial progress' : '教學進度', 'aria-valuemin': 1, 'aria-valuemax': STEPS.length, 'aria-valuenow': index + 1 },
            h('span', { style: { width: ((index + 1) / STEPS.length * 100) + '%' } })
          ),
          h('button', { type: 'button', className: 'bt-close', 'data-testid': 'tutorial-close', 'aria-label': english ? 'Close tutorial' : '關閉教學', onClick: close }, '×')
        ),
        h('div', { className: 'bt-body', ref: bodyRef },
          h('div', { className: 'bt-copy-panel' },
            h('p', { className: 'bt-kicker' }, (english ? 'STEP ' : '第 ') + (index + 1) + (english ? ' OF 4' : ' 步／共 4 步')),
            h('h2', { id: 'bt-title', 'data-testid': 'tutorial-stage-title' }, step.title[english ? 1 : 0]),
            h('p', { id: 'bt-copy', className: 'bt-description', 'data-testid': 'tutorial-stage-copy' }, step.copy[english ? 1 : 0])
          ),
          h('div', { className: 'bt-screens', 'aria-label': english ? 'Current app screenshots' : '現行 App 畫面' },
            STEP_IMAGES[index].map(function (image) {
              var textIndex = english ? 1 : 0;
              return h('figure', { className: 'bt-figure', key: image.name },
                h('img', {
                  className: 'bt-screenshot',
                  'data-testid': 'tutorial-screen',
                  src: './assets/tutorial/' + image.name + '-' + suffix + '.jpg',
                  alt: image.alt[textIndex],
                  width: 390,
                  height: 844
                }),
                h('figcaption', null, image.caption[textIndex])
              );
            })
          )
        ),
        h('footer', { className: 'bt-controls' },
          index > 0 ? h('button', { type: 'button', className: 'bt-previous', 'data-testid': 'tutorial-previous', onClick: function () { move(-1); } }, english ? 'Back' : '上一步') : h('span', { className: 'bt-footer-spacer', 'aria-hidden': 'true' }),
          props.onOpenHelp ? h('button', { type: 'button', className: 'bt-help', 'data-testid': 'tutorial-more-help', onClick: props.onOpenHelp }, english ? 'More tutorials' : '影片教學') : null,
          h('button', { type: 'button', className: 'bt-next', 'data-testid': 'tutorial-next', ref: nextRef, onClick: function () { if (index === STEPS.length - 1) close(); else move(1); } }, index === STEPS.length - 1 ? (english ? 'Finish' : '完成教學') : (english ? 'Next' : '下一步'))
        )
      )
    );
  }

  window.BillTutorial = BillTutorial;
})();


(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.React) return;
  var React = window.React;
  var h = React.createElement;
  var useState = React.useState;
  var useLayoutEffect = React.useLayoutEffect;

  function WorkflowSpotlight(props) {
    var baseStage = props.stage;
    var followUpState = useState(false);
    var showingFollowUp = followUpState[0];
    var setShowingFollowUp = followUpState[1];
    var stage = showingFollowUp && baseStage && baseStage.followUp ? baseStage.followUp : baseStage;
    useEffect(function () { setShowingFollowUp(false); }, [baseStage ? baseStage.key : '']);
    var visible = Boolean(props.enabled && stage);
    var pair = useState(null);
    var bounds = pair[0];
    var setBounds = pair[1];
    var key = stage ? stage.key : '';
    var targetName = stage ? stage.target : '';
    var selector = stage ? stage.selector : '';

    useLayoutEffect(function () {
      if (!visible || !selector) { setBounds(null); return undefined; }
      var target = document.querySelector(selector);
      if (!target || target.closest('[hidden], [inert]') || target.disabled) { setBounds(null); return undefined; }
      var frame = 0;
      function update() {
        var current = document.querySelector(selector);
        if (!current || current.closest('[hidden], [inert]') || current.disabled) { setBounds(null); return; }
        var rect = current.getBoundingClientRect();
        var style = window.getComputedStyle(current);
        if (!rect.width || !rect.height || style.display === 'none' || style.visibility === 'hidden') { setBounds(null); return; }
        var next = {
          top: rect.top - 5,
          left: rect.left - 5,
          width: rect.width + 10,
          height: rect.height + 10,
          placement: rect.top + rect.height / 2 > window.innerHeight * 0.52 ? 'above' : 'below'
        };
        setBounds(function (previous) {
          if (previous && Math.abs(previous.top - next.top) < 1 && Math.abs(previous.left - next.left) < 1
            && Math.abs(previous.width - next.width) < 1 && Math.abs(previous.height - next.height) < 1
            && previous.placement === next.placement) return previous;
          return next;
        });
      }
      target.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
      update();
      function schedule() { window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(update); }
      schedule();
      window.addEventListener('scroll', schedule, true);
      window.addEventListener('resize', schedule);
      var viewport = window.visualViewport;
      if (viewport) { viewport.addEventListener('resize', schedule); viewport.addEventListener('scroll', schedule); }
      var resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
      if (resizeObserver) resizeObserver.observe(target);
      return function () {
        window.cancelAnimationFrame(frame);
        window.removeEventListener('scroll', schedule, true);
        window.removeEventListener('resize', schedule);
        if (viewport) { viewport.removeEventListener('resize', schedule); viewport.removeEventListener('scroll', schedule); }
        if (resizeObserver) resizeObserver.disconnect();
      };
    }, [visible, key, targetName, selector]);

    if (!visible || !bounds) return null;
    var english = String(props.language || '').toLowerCase().indexOf('en') === 0;
    var step = Math.max(1, Math.min(4, Number(props.step) || 1));
    return h('div', {
      className: 'workflow-spotlight-root',
      'data-testid': 'interactive-guide',
      'data-step': String(step),
      'data-stage': key,
      'data-target': targetName,
      'data-selector': selector
    },
      h('div', {
        className: 'workflow-spotlight-focus',
        'data-testid': 'interactive-guide-spotlight',
        'data-target': targetName,
        'aria-hidden': 'true',
        style: { top: bounds.top + 'px', left: bounds.left + 'px', width: bounds.width + 'px', height: bounds.height + 'px' }
      }),
      h('section', {
        className: 'workflow-guide-card ' + (bounds.placement === 'above' ? 'is-above' : 'is-below'),
        'data-testid': 'interactive-guide-card',
        'aria-live': 'polite',
        'aria-atomic': 'true'
      },
        h('p', { className: 'workflow-guide-kicker' }, (english ? 'STEP ' : '第 ') + step + (english ? ' OF 4' : ' 步／共 4 步')),
        h('h2', { className: 'workflow-guide-title' }, stage.title),
        h('p', { className: 'workflow-guide-copy', 'data-testid': 'interactive-guide-copy' }, stage.copy),
        baseStage.followUp && !showingFollowUp && h('button', {
          type: 'button',
          className: 'workflow-guide-next',
          'data-testid': 'interactive-guide-next',
          onClick: function () { setShowingFollowUp(true); }
        }, baseStage.followUp.buttonLabel)
      )
    );
  }

  window.BillWorkflowSpotlight = WorkflowSpotlight;
})();
