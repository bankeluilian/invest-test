(function () {
  var data = window.InvestData;
  var engine = window.InvestEngine;

  var STORAGE_SESSION_KEY = 'invest_test_session_v2';
  var STORAGE_RESULT_KEY = 'invest_test_last_result_v2';

  var state = {
    sessionQuestions: [],
    currentQuestion: 0,
    answersById: {},
    isAnimating: false,
    lastView: 'start', // 'start' | 'test' | 'result'
    activeSchool: 'all',
    currentResult: null
  };

  function safeStorageGet(key) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // 隐私模式或禁用存储时静默降级
    }
  }

  function safeStorageRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (e) {
      // 忽略
    }
  }

  function saveSession() {
    if (!state.sessionQuestions.length) return;
    var compact = state.sessionQuestions.map(function (q) {
      return {
        id: q.id,
        dims: q.options.map(function (opt) { return opt.dim; })
      };
    });
    safeStorageSet(STORAGE_SESSION_KEY, {
      order: compact,
      currentQuestion: state.currentQuestion,
      answersById: state.answersById
    });
  }

  function restoreSessionObject(saved) {
    if (!saved || !Array.isArray(saved.order) || saved.order.length !== data.QUESTIONS.length) {
      return null;
    }
    var byId = {};
    for (var i = 0; i < data.QUESTIONS.length; i++) {
      byId[data.QUESTIONS[i].id] = data.QUESTIONS[i];
    }

    var rebuilt = [];
    for (var j = 0; j < saved.order.length; j++) {
      var item = saved.order[j];
      var orig = byId[item.id];
      if (!orig || !Array.isArray(item.dims) || item.dims.length !== orig.options.length) {
        return null;
      }
      var optMap = {};
      for (var k = 0; k < orig.options.length; k++) {
        optMap[orig.options[k].dim] = orig.options[k];
      }
      var rebuiltOpts = [];
      for (var m = 0; m < item.dims.length; m++) {
        if (!optMap[item.dims[m]]) return null;
        rebuiltOpts.push(optMap[item.dims[m]]);
      }
      rebuilt.push({ id: orig.id, q: orig.q, options: rebuiltOpts });
    }

    var idx = typeof saved.currentQuestion === 'number'
      ? Math.max(0, Math.min(rebuilt.length - 1, saved.currentQuestion))
      : 0;

    return {
      questions: rebuilt,
      currentQuestion: idx,
      answersById: saved.answersById && typeof saved.answersById === 'object' ? saved.answersById : {}
    };
  }

  function showToast(message) {
    var toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(function () {
      toast.classList.remove('show');
    }, 2200);
  }

  function createAvatarImg(master, largeFallback) {
    var img = document.createElement('img');
    img.src = 'image/' + master.img;
    img.alt = master.name;
    img.loading = 'lazy';
    img.addEventListener('error', function () {
      var parent = img.parentElement;
      if (!parent) return;
      parent.textContent = '';
      var span = document.createElement('span');
      span.textContent = master.name.charAt(0);
      if (largeFallback) {
        span.style.fontSize = '30px';
      }
      parent.appendChild(span);
    });
    return img;
  }

  function updateTabLabel() {
    var tabTest = document.getElementById('tabTest');
    if (!tabTest) return;
    if (state.lastView === 'result') {
      tabTest.textContent = '测试结果';
    } else if (state.lastView === 'test') {
      tabTest.textContent = '性格测评';
    } else {
      tabTest.textContent = '开始测试';
    }
  }

  function showScreen(screenId, showNav) {
    document.getElementById('startScreen').classList.toggle('hidden', screenId !== 'startScreen');
    document.getElementById('appNav').classList.toggle('hidden', !showNav);

    var screens = document.querySelectorAll('.screen');
    for (var i = 0; i < screens.length; i++) {
      screens[i].classList.remove('active');
    }
    if (screenId !== 'startScreen') {
      var target = document.getElementById(screenId);
      if (target) target.classList.add('active');
    }
    updateTabLabel();
  }

  function refreshStartScreenButtons() {
    var resumeBtn = document.getElementById('resumeBtn');
    var startNewBtn = document.getElementById('startNewBtn');
    var lastResultBtn = document.getElementById('lastResultBtn');

    var savedSession = restoreSessionObject(safeStorageGet(STORAGE_SESSION_KEY));
    var answeredCount = savedSession ? Object.keys(savedSession.answersById).length : 0;

    if (savedSession && answeredCount > 0 && answeredCount < data.QUESTIONS.length) {
      resumeBtn.textContent = '继续上次测评（已完成 ' + answeredCount + ' / ' + data.QUESTIONS.length + ' 题）';
      resumeBtn.classList.remove('hidden');
      startNewBtn.textContent = '重新开始测试';
    } else {
      resumeBtn.classList.add('hidden');
      startNewBtn.textContent = '开始测试';
    }

    var savedResult = safeStorageGet(STORAGE_RESULT_KEY);
    if (savedResult && savedResult.answersById) {
      lastResultBtn.classList.remove('hidden');
    } else {
      lastResultBtn.classList.add('hidden');
    }
  }

  window.startTest = function (reset) {
    if (reset || !state.sessionQuestions.length) {
      state.sessionQuestions = engine.createQuizSession(data.QUESTIONS);
      state.currentQuestion = 0;
      state.answersById = {};
      saveSession();
    }
    state.isAnimating = false;
    state.lastView = 'test';
    setActiveTabButton('test');
    showScreen('testScreen', true);
    renderQuestion(false);
  };

  window.resumeSavedSession = function () {
    var restored = restoreSessionObject(safeStorageGet(STORAGE_SESSION_KEY));
    if (!restored) {
      window.startTest(true);
      return;
    }
    state.sessionQuestions = restored.questions;
    state.currentQuestion = restored.currentQuestion;
    state.answersById = restored.answersById;
    state.isAnimating = false;
    state.lastView = 'test';
    setActiveTabButton('test');
    showScreen('testScreen', true);
    renderQuestion(false);
  };

  window.viewSavedResult = function () {
    var saved = safeStorageGet(STORAGE_RESULT_KEY);
    if (!saved || !saved.answersById) return;
    state.answersById = saved.answersById;
    state.lastView = 'result';
    renderResult();
  };

  window.openMastersFromStart = function () {
    state.lastView = 'start';
    setActiveTabButton('masters');
    showScreen('mastersScreen', true);
    renderSchoolFilters();
    renderMasters();
  };

  function setActiveTabButton(tabName) {
    var tabTest = document.getElementById('tabTest');
    var tabMasters = document.getElementById('tabMasters');
    var isTest = tabName === 'test';
    tabTest.classList.toggle('active', isTest);
    tabMasters.classList.toggle('active', !isTest);
    tabTest.setAttribute('aria-selected', String(isTest));
    tabMasters.setAttribute('aria-selected', String(!isTest));
  }

  window.switchTab = function (tab) {
    if (tab === 'masters') {
      setActiveTabButton('masters');
      showScreen('mastersScreen', true);
      renderSchoolFilters();
      renderMasters();
      return;
    }

    setActiveTabButton('test');
    if (state.lastView === 'result' && state.currentResult) {
      showScreen('resultScreen', true);
    } else if (state.lastView === 'test' && state.sessionQuestions.length) {
      showScreen('testScreen', true);
      renderQuestion(false);
    } else {
      window.startTest(true);
    }
  };

  function renderQuestion(animate) {
    var q = state.sessionQuestions[state.currentQuestion];
    if (!q) return;

    var total = state.sessionQuestions.length;
    var progress = Math.round(((state.currentQuestion + 1) / total) * 100);
    document.getElementById('progressText').textContent = '第 ' + (state.currentQuestion + 1) + ' 题 / 共 ' + total + ' 题';
    document.getElementById('progressPercent').textContent = progress + '%';
    document.getElementById('progressFill').style.width = progress + '%';
    document.getElementById('progressBar').setAttribute('aria-valuenow', String(progress));

    var prevBtn = document.getElementById('prevQuestionBtn');
    prevBtn.disabled = state.currentQuestion === 0;

    var card = document.getElementById('questionCard');
    var fillContent = function () {
      document.getElementById('questionNumber').textContent = '第 ' + (state.currentQuestion + 1) + ' 题';
      document.getElementById('questionText').textContent = q.q;

      var container = document.getElementById('optionsContainer');
      container.textContent = '';
      var letters = ['A', 'B', 'C', 'D'];
      var selectedDim = state.answersById[q.id];

      for (var i = 0; i < q.options.length; i++) {
        (function (optIdx, opt) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'option-btn' + (selectedDim === opt.dim ? ' selected' : '');
          btn.addEventListener('click', function () {
            window.selectOption(optIdx);
          });

          var letterSpan = document.createElement('span');
          letterSpan.className = 'option-letter';
          letterSpan.textContent = letters[optIdx];

          var textSpan = document.createElement('span');
          textSpan.className = 'option-text';
          textSpan.textContent = opt.text;

          btn.appendChild(letterSpan);
          btn.appendChild(textSpan);
          container.appendChild(btn);
        })(i, q.options[i]);
      }

      card.style.opacity = '1';
      card.style.transform = 'translateY(0)';
      state.isAnimating = false;
    };

    if (!animate) {
      fillContent();
      return;
    }

    card.style.opacity = '0';
    card.style.transform = 'translateY(8px)';
    window.setTimeout(fillContent, 160);
  }

  window.selectOption = function (optionIndex) {
    if (state.isAnimating) return;
    var q = state.sessionQuestions[state.currentQuestion];
    if (!q || !q.options[optionIndex]) return;

    state.isAnimating = true;
    var btns = document.querySelectorAll('#optionsContainer .option-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('selected', i === optionIndex);
    }

    state.answersById[q.id] = q.options[optionIndex].dim;
    saveSession();

    window.setTimeout(function () {
      if (state.currentQuestion < state.sessionQuestions.length - 1) {
        state.currentQuestion++;
        saveSession();
        renderQuestion(true);
      } else {
        safeStorageRemove(STORAGE_SESSION_KEY);
        safeStorageSet(STORAGE_RESULT_KEY, {
          answersById: state.answersById,
          timestamp: Date.now()
        });
        renderResult();
      }
    }, 260);
  };

  window.prevQuestion = function () {
    if (state.isAnimating || state.currentQuestion <= 0) return;
    state.currentQuestion--;
    saveSession();
    renderQuestion(true);
  };

  window.confirmRestart = function () {
    state.isAnimating = false;
    state.lastView = 'start';
    refreshStartScreenButtons();
    showScreen('startScreen', false);
  };

  function renderSchoolFilters() {
    var container = document.getElementById('schoolFilters');
    if (!container) return;
    container.textContent = '';

    for (var i = 0; i < data.SCHOOLS.length; i++) {
      (function (school) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'filter-pill' + (state.activeSchool === school.id ? ' active' : '');
        btn.textContent = school.label;
        btn.addEventListener('click', function () {
          state.activeSchool = school.id;
          renderSchoolFilters();
          renderMasters();
        });
        container.appendChild(btn);
      })(data.SCHOOLS[i]);
    }
  }

  function renderMasters() {
    var grid = document.getElementById('mastersGrid');
    if (!grid) return;
    grid.textContent = '';

    for (var i = 0; i < data.MASTERS.length; i++) {
      (function (master, idx) {
        if (state.activeSchool !== 'all' && master.school !== state.activeSchool) {
          return;
        }
        var card = document.createElement('button');
        card.type = 'button';
        card.className = 'master-card';
        card.addEventListener('click', function () {
          window.showMasterModal(idx);
        });

        var header = document.createElement('div');
        header.className = 'master-header';

        var avatar = document.createElement('div');
        avatar.className = 'master-avatar';
        avatar.appendChild(createAvatarImg(master, false));

        var info = document.createElement('div');
        info.className = 'master-info';
        var h3 = document.createElement('h3');
        h3.textContent = master.name;
        var en = document.createElement('div');
        en.className = 'master-en';
        en.textContent = master.en;
        info.appendChild(h3);
        info.appendChild(en);

        var schoolBadge = document.createElement('span');
        schoolBadge.className = 'master-school-badge';
        schoolBadge.textContent = master.schoolLabel;

        header.appendChild(avatar);
        header.appendChild(info);
        header.appendChild(schoolBadge);

        var tagsWrap = document.createElement('div');
        tagsWrap.className = 'master-tags';
        for (var j = 0; j < master.tags.length; j++) {
          var tag = document.createElement('span');
          tag.className = 'tag';
          tag.textContent = master.tags[j];
          tagsWrap.appendChild(tag);
        }

        var desc = document.createElement('div');
        desc.className = 'master-desc';
        desc.textContent = master.desc.length > 52 ? master.desc.substring(0, 52) + '...' : master.desc;

        card.appendChild(header);
        card.appendChild(tagsWrap);
        card.appendChild(desc);
        grid.appendChild(card);
      })(data.MASTERS[i], i);
    }
  }

  function renderProfileBars(container, values, maxVal) {
    container.textContent = '';
    for (var i = 0; i < data.DIMENSIONS.length; i++) {
      var dim = data.DIMENSIONS[i];
      var val = values[i];
      var pct = maxVal > 0 ? Math.round((val / maxVal) * 100) : 0;

      var row = document.createElement('div');
      row.className = 'score-bar-row';

      var label = document.createElement('span');
      label.className = 'score-label';
      label.textContent = dim.label;

      var bg = document.createElement('div');
      bg.className = 'score-bar-bg';
      var fill = document.createElement('div');
      fill.className = 'score-bar-fill ' + dim.cls;
      fill.setAttribute('data-target-width', pct + '%');
      bg.appendChild(fill);

      var num = document.createElement('span');
      num.className = 'score-num';
      num.textContent = maxVal === 1 ? pct + '%' : String(val);

      row.appendChild(label);
      row.appendChild(bg);
      row.appendChild(num);
      container.appendChild(row);
    }

    window.setTimeout(function () {
      var fills = container.querySelectorAll('.score-bar-fill');
      for (var j = 0; j < fills.length; j++) {
        fills[j].style.width = fills[j].getAttribute('data-target-width');
      }
    }, 80);
  }

  function renderRadarChart(counts, total) {
    var wrap = document.getElementById('radarChart');
    if (!wrap) return;
    var cx = 105;
    var cy = 105;
    var radius = 68;
    var maxScore = Math.max(counts.A, counts.B, counts.C, counts.D, Math.ceil(total * 0.48));

    // 上(A 价值), 右(B 趋势), 下(C 均衡), 左(D 量化)
    var axes = [
      { key: 'A', label: '价值', dx: 0, dy: -1, lx: 0, ly: -16 },
      { key: 'B', label: '趋势', dx: 1, dy: 0, lx: 20, ly: 4 },
      { key: 'C', label: '均衡', dx: 0, dy: 1, lx: 0, ly: 20 },
      { key: 'D', label: '量化', dx: -1, dy: 0, lx: -20, ly: 4 }
    ];

    var svgParts = ['<svg viewBox="0 0 210 210" xmlns="http://www.w3.org/2000/svg">'];

    // 同心菱形参考线
    var rings = [0.25, 0.5, 0.75, 1];
    for (var r = 0; r < rings.length; r++) {
      var rr = radius * rings[r];
      var pts = axes.map(function (ax) {
        return (cx + ax.dx * rr).toFixed(1) + ',' + (cy + ax.dy * rr).toFixed(1);
      }).join(' ');
      svgParts.push('<polygon points="' + pts + '" fill="none" stroke="#e2d7c7" stroke-width="1"/>');
    }

    // 十字轴线
    svgParts.push('<line x1="' + cx + '" y1="' + (cy - radius) + '" x2="' + cx + '" y2="' + (cy + radius) + '" stroke="#e2d7c7" stroke-width="1"/>');
    svgParts.push('<line x1="' + (cx - radius) + '" y1="' + cy + '" x2="' + (cx + radius) + '" y2="' + cy + '" stroke="#e2d7c7" stroke-width="1"/>');

    // 用户四维面积多边形
    var dataPoints = [];
    for (var i = 0; i < axes.length; i++) {
      var val = counts[axes[i].key];
      var ratio = Math.max(0.12, Math.min(1, val / maxScore));
      var px = cx + axes[i].dx * radius * ratio;
      var py = cy + axes[i].dy * radius * ratio;
      dataPoints.push({ x: px, y: py });
    }
    var polyPts = dataPoints.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
    svgParts.push('<polygon points="' + polyPts + '" fill="rgba(196,167,125,0.34)" stroke="#8b7355" stroke-width="2" stroke-linejoin="round"/>');

    for (var d = 0; d < dataPoints.length; d++) {
      svgParts.push('<circle cx="' + dataPoints[d].x.toFixed(1) + '" cy="' + dataPoints[d].y.toFixed(1) + '" r="3.5" fill="#8b7355" stroke="#ffffff" stroke-width="1.5"/>');
    }

    // 轴标签
    for (var t = 0; t < axes.length; t++) {
      var ax = axes[t];
      var tx = cx + ax.dx * radius + ax.lx;
      var ty = cy + ax.dy * radius + ax.ly;
      svgParts.push('<text x="' + tx + '" y="' + ty + '" text-anchor="middle" font-size="11" fill="#666666" font-family="Noto Sans SC, sans-serif">' + ax.label + '</text>');
    }

    svgParts.push('</svg>');
    wrap.innerHTML = svgParts.join('');
  }

  function renderResult() {
    var result = engine.evaluateResult(
      state.answersById,
      data.QUESTIONS,
      data.MASTERS,
      data.TYPE_DATA
    );
    state.currentResult = result;
    state.lastView = 'result';
    setActiveTabButton('test');
    showScreen('resultScreen', true);

    var primary = result.primaryData;
    document.getElementById('resultIcon').textContent = primary.icon;
    document.getElementById('resultType').textContent = primary.name;
    document.getElementById('resultEn').textContent = primary.en;

    var compBadge = document.getElementById('resultCompositeBadge');
    if (result.isComposite && result.compositeBadge) {
      compBadge.textContent = result.compositeBadge;
      compBadge.classList.remove('hidden');
    } else {
      compBadge.classList.add('hidden');
    }

    document.getElementById('resultScoreText').textContent =
      '主导维度得分 ' + result.dominantScore + ' / ' + result.total +
      ' · 大师风格契合度 ' + result.topMatch.similarity + '%';

    // 主匹配大师卡片
    var topMaster = result.topMatch.master;
    var topIndex = result.topMatch.index;
    document.getElementById('matchMainBtn').onclick = function () {
      window.showMasterModal(topIndex);
    };

    var matchAvatar = document.getElementById('matchAvatar');
    matchAvatar.textContent = '';
    matchAvatar.appendChild(createAvatarImg(topMaster, true));

    document.getElementById('matchName').textContent = topMaster.name;
    document.getElementById('matchEn').textContent = topMaster.en;
    document.getElementById('matchSimilarity').textContent = '风格基因契合度 ' + result.topMatch.similarity + '%';

    var matchTagsEl = document.getElementById('matchTags');
    matchTagsEl.textContent = '';
    for (var i = 0; i < topMaster.tags.length; i++) {
      var sp = document.createElement('span');
      sp.className = 'match-tag';
      sp.textContent = topMaster.tags[i];
      matchTagsEl.appendChild(sp);
    }

    // 次高契合大师
    var runnerUpsEl = document.getElementById('runnerUpsList');
    runnerUpsEl.textContent = '';
    for (var r = 0; r < result.runnerUps.length; r++) {
      (function (item) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'runner-up-chip';
        chip.addEventListener('click', function () {
          window.showMasterModal(item.index);
        });

        var img = document.createElement('img');
        img.src = 'image/' + item.master.img;
        img.alt = item.master.name;
        img.addEventListener('error', function () {
          img.style.display = 'none';
        });

        var nameSpan = document.createElement('span');
        nameSpan.textContent = item.master.name;

        var simSpan = document.createElement('span');
        simSpan.className = 'runner-up-sim';
        simSpan.textContent = item.similarity + '%';

        chip.appendChild(img);
        chip.appendChild(nameSpan);
        chip.appendChild(simSpan);
        runnerUpsEl.appendChild(chip);
      })(result.runnerUps[r]);
    }

    // 解读、特质、图表、建议
    document.getElementById('resultDescText').textContent = result.combinedDesc;

    var traitsGrid = document.getElementById('traitsGrid');
    traitsGrid.textContent = '';
    var traitTypes = ['type-a', 'type-b', 'type-c', 'type-d'];
    var traitEmojis = ['◉', '◎', '◇', '○'];
    for (var t = 0; t < primary.traits.length; t++) {
      var tCard = document.createElement('div');
      tCard.className = 'trait-card';
      var tIcon = document.createElement('div');
      tIcon.className = 'trait-icon-wrap ' + traitTypes[t % 4];
      tIcon.textContent = traitEmojis[t % 4];
      var tName = document.createElement('div');
      tName.className = 'trait-name';
      tName.textContent = primary.traits[t];
      tCard.appendChild(tIcon);
      tCard.appendChild(tName);
      traitsGrid.appendChild(tCard);
    }

    renderRadarChart(result.counts, result.total);
    renderProfileBars(
      document.getElementById('scoreBars'),
      [result.counts.A, result.counts.B, result.counts.C, result.counts.D],
      result.total
    );

    var adviceList = document.getElementById('adviceList');
    adviceList.textContent = '';
    for (var a = 0; a < result.combinedAdvice.length; a++) {
      var aItem = document.createElement('div');
      aItem.className = 'advice-item';
      var aNum = document.createElement('span');
      aNum.className = 'advice-num';
      aNum.textContent = String(a + 1);
      var aText = document.createElement('span');
      aText.className = 'advice-text';
      aText.textContent = result.combinedAdvice[a];
      aItem.appendChild(aNum);
      aItem.appendChild(aText);
      adviceList.appendChild(aItem);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  window.restartTest = function () {
    state.currentQuestion = 0;
    state.answersById = {};
    state.sessionQuestions = [];
    state.currentResult = null;
    state.isAnimating = false;
    state.lastView = 'start';
    safeStorageRemove(STORAGE_SESSION_KEY);
    refreshStartScreenButtons();
    showScreen('startScreen', false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  window.showMasterModal = function (idx) {
    var m = data.MASTERS[idx];
    if (!m) return;

    var avatarEl = document.getElementById('modalAvatar');
    avatarEl.textContent = '';
    avatarEl.appendChild(createAvatarImg(m, false));

    document.getElementById('modalName').textContent = m.name;
    document.getElementById('modalEn').textContent = m.en + ' · ' + m.schoolLabel;

    var tagsEl = document.getElementById('modalTags');
    tagsEl.textContent = '';
    for (var i = 0; i < m.tags.length; i++) {
      var tag = document.createElement('span');
      tag.className = 'modal-tag';
      tag.textContent = m.tags[i];
      tagsEl.appendChild(tag);
    }

    document.getElementById('modalDesc').textContent = m.desc;
    document.getElementById('modalQuote').textContent = m.quote;
    renderProfileBars(document.getElementById('modalProfileBars'), m.profile, 1);

    document.getElementById('modalOverlay').classList.add('show');
    document.body.style.overflow = 'hidden';
  };

  window.hideMasterModal = function () {
    document.getElementById('modalOverlay').classList.remove('show');
    document.body.style.overflow = '';
  };

  window.closeModal = function (e) {
    if (e.target === document.getElementById('modalOverlay')) {
      window.hideMasterModal();
    }
  };

  window.copyResultSummary = function () {
    if (!state.currentResult) return;
    var r = state.currentResult;
    var summary = [
      '【金融投资性格测试结果】',
      '主性格类型：' + r.primaryData.name + (r.compositeBadge ? '（' + r.compositeBadge + '）' : ''),
      '最契合大师：' + r.topMatch.master.name + '（契合度 ' + r.topMatch.similarity + '%）',
      '四维得分：价值 ' + r.counts.A + ' | 趋势 ' + r.counts.B + ' | 均衡 ' + r.counts.C + ' | 量化 ' + r.counts.D,
      '核心特质：' + r.primaryData.traits.join(' · ')
    ].join('\n');

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(summary).then(function () {
        showToast('已复制测试结果摘要');
      }, function () {
        fallbackCopyText(summary);
      });
    } else {
      fallbackCopyText(summary);
    }
  };

  function fallbackCopyText(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast('已复制测试结果摘要');
    } catch (e) {
      showToast('复制失败，请手动截图分享');
    }
    document.body.removeChild(ta);
  }

  function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight) {
    var line = '';
    var currY = y;
    for (var i = 0; i < text.length; i++) {
      var testLine = line + text[i];
      if (ctx.measureText(testLine).width > maxWidth && i > 0) {
        ctx.fillText(line, x, currY);
        line = text[i];
        currY += lineHeight;
      } else {
        line = testLine;
      }
    }
    if (line) ctx.fillText(line, x, currY);
    return currY;
  }

  function drawPosterCanvas(r, masterImgOrNull) {
    var w = 750;
    var h = 1060;
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');

    // 背景
    var bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#f2ece2');
    bgGrad.addColorStop(0.45, '#faf8f5');
    bgGrad.addColorStop(1, '#f4efe6');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 顶部徽章
    ctx.fillStyle = '#8b7355';
    ctx.font = '600 20px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('INVESTMENT DNA · 投资性格报告', w / 2, 74);

    // 主性格
    ctx.fillStyle = '#1a1a1a';
    ctx.font = '700 48px "Noto Serif SC", serif';
    ctx.fillText(r.primaryData.icon + '  ' + r.primaryData.name, w / 2, 146);

    ctx.fillStyle = '#8c857b';
    ctx.font = '500 20px "Noto Sans SC", sans-serif';
    var subText = r.compositeBadge ? r.primaryData.en + ' · ' + r.compositeBadge : r.primaryData.en;
    ctx.fillText(subText, w / 2, 188);

    // 主卡片背景
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(48, 224, w - 96, 370, 28);
    ctx.fill();
    ctx.strokeStyle = 'rgba(196,167,125,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#8b7355';
    ctx.font = '600 18px "Noto Sans SC", sans-serif';
    ctx.fillText('最契合的投资大师 · 契合度 ' + r.topMatch.similarity + '%', w / 2, 268);

    // 大师头像
    var ax = w / 2;
    var ay = 352;
    var ar = 56;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax, ay, ar, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (masterImgOrNull) {
      ctx.drawImage(masterImgOrNull, ax - ar, ay - ar, ar * 2, ar * 2);
    } else {
      ctx.fillStyle = '#e8dfd3';
      ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
      ctx.fillStyle = '#8b7355';
      ctx.font = '700 42px "Noto Serif SC", serif';
      ctx.fillText(r.topMatch.master.name.charAt(0), ax, ay + 15);
    }
    ctx.restore();

    ctx.fillStyle = '#1a1a1a';
    ctx.font = '700 32px "Noto Serif SC", serif';
    ctx.fillText(r.topMatch.master.name, w / 2, 448);

    ctx.fillStyle = '#666666';
    ctx.font = 'italic 20px "Noto Sans SC", sans-serif';
    wrapCanvasText(ctx, r.topMatch.master.quote, w / 2, 496, w - 170, 30);

    // 四维得分条
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(48, 620, w - 96, 260, 28);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1a1a1a';
    ctx.font = '600 22px "Noto Serif SC", serif';
    ctx.fillText('四维投资基因分布（满分 25）', 84, 668);

    var dims = [
      { label: '价值投资', val: r.counts.A, color: '#10b981' },
      { label: '趋势风控', val: r.counts.B, color: '#3b82f6' },
      { label: '系统均衡', val: r.counts.C, color: '#8b5cf6' },
      { label: '量化科技', val: r.counts.D, color: '#c4a77d' }
    ];
    for (var i = 0; i < dims.length; i++) {
      var rowY = 716 + i * 42;
      ctx.fillStyle = '#555555';
      ctx.font = '400 20px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(dims[i].label, 84, rowY);

      ctx.fillStyle = '#e8dfd3';
      ctx.beginPath();
      ctx.roundRect(196, rowY - 14, 410, 14, 7);
      ctx.fill();

      var barW = Math.max(10, (dims[i].val / r.total) * 410);
      ctx.fillStyle = dims[i].color;
      ctx.beginPath();
      ctx.roundRect(196, rowY - 14, barW, 14, 7);
      ctx.fill();

      ctx.fillStyle = '#1a1a1a';
      ctx.textAlign = 'right';
      ctx.font = '600 20px "Noto Sans SC", sans-serif';
      ctx.fillText(String(dims[i].val), 664, rowY);
    }

    // 底部信息
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8c857b';
    ctx.font = '400 18px "Noto Sans SC", sans-serif';
    ctx.fillText('核心特质：' + r.primaryData.traits.join('  ·  '), w / 2, 938);
    ctx.font = '400 16px "Noto Sans SC", sans-serif';
    ctx.fillText('本测试仅供娱乐参考，不构成任何投资建议', w / 2, 994);

    return canvas;
  }

  window.openPosterModal = function () {
    if (!state.currentResult) return;
    var r = state.currentResult;
    var img = new Image();

    var finalizePoster = function (loadedImg) {
      var dataUrl = '';
      try {
        dataUrl = drawPosterCanvas(r, loadedImg).toDataURL('image/png');
      } catch (e) {
        // file:// 协议下本地图片绘制会导致 canvas 污染，降级为无图片纯文字头像海报
        dataUrl = drawPosterCanvas(r, null).toDataURL('image/png');
      }
      document.getElementById('posterPreviewImg').src = dataUrl;
      document.getElementById('posterDownloadLink').href = dataUrl;
      document.getElementById('posterOverlay').classList.add('show');
      document.body.style.overflow = 'hidden';
    };

    img.onload = function () { finalizePoster(img); };
    img.onerror = function () { finalizePoster(null); };
    img.src = 'image/' + r.topMatch.master.img;
  };

  window.hidePosterModal = function () {
    document.getElementById('posterOverlay').classList.remove('show');
    document.body.style.overflow = '';
  };

  window.closePosterModal = function (e) {
    if (e.target === document.getElementById('posterOverlay')) {
      window.hidePosterModal();
    }
  };

  // 键盘快捷键、显式关闭按钮与弹窗下拉关闭支持
  function bindGlobalEvents() {
    var modalCloseBtn = document.getElementById('modalCloseBtn');
    if (modalCloseBtn) {
      modalCloseBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        window.hideMasterModal();
      });
    }
    var posterCloseBtn = document.getElementById('posterCloseBtn');
    if (posterCloseBtn) {
      posterCloseBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        window.hidePosterModal();
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (document.getElementById('posterOverlay').classList.contains('show')) {
          window.hidePosterModal();
          return;
        }
        if (document.getElementById('modalOverlay').classList.contains('show')) {
          window.hideMasterModal();
          return;
        }
      }

      var testActive = document.getElementById('testScreen').classList.contains('active');
      var anyModalOpen = document.getElementById('modalOverlay').classList.contains('show') ||
        document.getElementById('posterOverlay').classList.contains('show');
      if (!testActive || anyModalOpen) return;

      var keyMap = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, A: 0, b: 1, B: 1, c: 2, C: 2, d: 3, D: 3 };
      if (keyMap.hasOwnProperty(e.key)) {
        window.selectOption(keyMap[e.key]);
      } else if (e.key === 'ArrowLeft') {
        window.prevQuestion();
      }
    });

    // 移动端底部弹窗下拉关闭手势
    var modalContent = document.getElementById('modalContent');
    var touchStartY = 0;
    modalContent.addEventListener('touchstart', function (e) {
      if (modalContent.scrollTop === 0 && e.touches.length === 1) {
        touchStartY = e.touches[0].clientY;
      } else {
        touchStartY = 0;
      }
    }, { passive: true });
    modalContent.addEventListener('touchend', function (e) {
      if (touchStartY && e.changedTouches.length === 1) {
        var deltaY = e.changedTouches[0].clientY - touchStartY;
        if (deltaY > 75) window.hideMasterModal();
      }
      touchStartY = 0;
    }, { passive: true });
  }

  refreshStartScreenButtons();
  bindGlobalEvents();
})();
