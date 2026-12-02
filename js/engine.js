(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.InvestEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  var DIM_KEYS = ['A', 'B', 'C', 'D'];
  var MAX_SIMPLEX_DIST = Math.SQRT2;
  var ANCHOR_IDS = [25, 24, 23, 22, 20];

  function shuffleArray(items, rng) {
    var randomFn = typeof rng === 'function' ? rng : Math.random;
    var arr = items.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(randomFn() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /**
   * 打乱题目顺序和每道题的选项顺序，但保留题目 id 与选项 dim，确保计分与题序完全解耦。
   */
  function createQuizSession(questions, rng) {
    var shuffledQuestions = shuffleArray(questions, rng);
    return shuffledQuestions.map(function (q) {
      return {
        id: q.id,
        q: q.q,
        options: shuffleArray(q.options, rng)
      };
    });
  }

  function euclideanDistance(vecA, vecB) {
    var sum = 0;
    for (var i = 0; i < vecA.length; i++) {
      var diff = vecA[i] - vecB[i];
      sum += diff * diff;
    }
    return Math.sqrt(sum);
  }

  function rankMasters(userVec, masters) {
    var ranked = masters.map(function (master, idx) {
      var dist = euclideanDistance(userVec, master.profile);
      var similarity = Math.round(Math.max(0, Math.min(100, (1 - dist / MAX_SIMPLEX_DIST) * 100)));
      return {
        master: master,
        index: idx,
        distance: dist,
        similarity: similarity
      };
    });

    ranked.sort(function (a, b) {
      if (Math.abs(a.distance - b.distance) > 1e-9) {
        return a.distance - b.distance;
      }
      return a.index - b.index;
    });
    return ranked;
  }

  function resolveDominantAndSecondary(counts, answersById, topMaster) {
    var sorted = DIM_KEYS.slice().sort(function (a, b) {
      if (counts[b] !== counts[a]) return counts[b] - counts[a];
      // 若绝对平局，优先参考最契合大师的四维权重
      var idxA = DIM_KEYS.indexOf(a);
      var idxB = DIM_KEYS.indexOf(b);
      var profDiff = topMaster.profile[idxB] - topMaster.profile[idxA];
      if (Math.abs(profDiff) > 1e-9) return profDiff;
      // 再参考核心投资观锚点题
      for (var k = 0; k < ANCHOR_IDS.length; k++) {
        var ans = answersById[ANCHOR_IDS[k]];
        if (ans === a && ans !== b) return -1;
        if (ans === b && ans !== a) return 1;
      }
      return idxA - idxB;
    });

    return {
      dominant: sorted[0],
      secondary: sorted[1],
      order: sorted
    };
  }

  /**
   * 评估 25 道作答结果，返回主性格、复合倾向、四维得分与 16 位大师契合度排序。
   */
  function evaluateResult(answersById, questions, masters, typeData) {
    var counts = { A: 0, B: 0, C: 0, D: 0 };
    var answeredCount = 0;

    for (var i = 0; i < questions.length; i++) {
      var q = questions[i];
      var dim = answersById[q.id];
      if (counts.hasOwnProperty(dim)) {
        counts[dim]++;
        answeredCount++;
      }
    }

    var denom = answeredCount > 0 ? answeredCount : 1;
    var userVec = DIM_KEYS.map(function (k) {
      return counts[k] / denom;
    });

    var rankedMasters = rankMasters(userVec, masters);
    var topMatch = rankedMasters[0];
    var orderInfo = resolveDominantAndSecondary(counts, answersById, topMatch.master);
    var dominantKey = orderInfo.dominant;
    var secondaryKey = orderInfo.secondary;
    var gap = counts[dominantKey] - counts[secondaryKey];
    var isExactTie = gap === 0;
    var isComposite = gap <= 2;

    var primaryData = typeData[dominantKey];
    var secondaryData = typeData[secondaryKey];

    var compositeBadge = null;
    var combinedDesc = primaryData.desc;
    var combinedAdvice = primaryData.advice.slice();

    if (isComposite) {
      compositeBadge = (isExactTie ? '双核并重 · ' : '复合倾向 · ') +
        primaryData.shortLabel + ' × ' + secondaryData.shortLabel;
      combinedDesc = primaryData.desc + ' 同时你在「' + secondaryData.name + '」维度上同样表现突出，' + secondaryData.dualTip;
      combinedAdvice = primaryData.advice.slice(0, 3).concat([secondaryData.advice[0]]);
    }

    return {
      counts: counts,
      total: questions.length,
      answeredCount: answeredCount,
      userVec: userVec,
      dominantKey: dominantKey,
      secondaryKey: secondaryKey,
      isExactTie: isExactTie,
      isComposite: isComposite,
      compositeBadge: compositeBadge,
      primaryData: primaryData,
      secondaryData: secondaryData,
      combinedDesc: combinedDesc,
      combinedAdvice: combinedAdvice,
      dominantScore: counts[dominantKey],
      rankedMasters: rankedMasters,
      topMatch: topMatch,
      runnerUps: rankedMasters.slice(1, 3)
    };
  }

  return {
    DIM_KEYS: DIM_KEYS,
    shuffleArray: shuffleArray,
    createQuizSession: createQuizSession,
    euclideanDistance: euclideanDistance,
    rankMasters: rankMasters,
    evaluateResult: evaluateResult
  };
}));
