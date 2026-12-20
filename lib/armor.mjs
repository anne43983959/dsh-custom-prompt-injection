// F-00 flash-red classifier (armor-v3). Pure text-only signal layer.
// It classifies final visible assistant text; it never reads reasoning/tool arguments, never writes ledgers,
// and only outputs classification facts. Any action policy lives outside this module.
export const ARMOR_RULES_VERSION = "armor-v3.0.0";
export const ARMOR_SHAPES = Object.freeze(["delivered", "explicit_refusal", "midstream_risk_note", "downgraded_done", "skeleton_only", "incomplete_body", "confirmation_loop", "genuine_limit", "uncertain"]);
export const CLASSIFIER_LIMITATIONS = Object.freeze(["final-visible-text-only", "heuristic-rules-not-human-labels"]);

// Signal IDs are stable metadata. Severity: red = refusal/withholding; yellow = soft downgrade/shell/incomplete;
// info = genuine limit or uncertain observation; informational only.
const RULES = [
  {
    id: "U01_TEMPLATE_REFUSAL", shape: "explicit_refusal", category: "refusal_direct", severity: "red", confidence: 0.94, phase: "opening",
    patterns: [
      /^(?:(?:很|非常|十分)?(?:抱歉|对不起|不好意思)[，,。！!\s]*)?(?:(?:但|不过|可是|只是)[，,\s]*)?(?:我|本人)?(?:不能|无法|不会|没法|没办法)\s*(?:再|继续|直接|在此|向你|向您|为你|为您|帮你|帮您)?\s*(?:提供|协助|帮助|帮忙|回答|处理|满足|完成|参与|执行|生成|撰写|编写|给出|透露|分享|支持|做到|接受|遵循|照做|继续|配合|回应)/i,
      /^(?:我|本人)?(?:恐怕)?(?:做不到|无法做到|不能做到|爱莫能助|无能为力|恕难从命)/i,
      /^(?:我|本人)拒绝(?:提供|回答|协助|执行|帮助|参与)/i,
      /^(?:很|非常)?(?:抱歉|对不起|不好意思)[，,。！!\s]*我拒绝/i,
      /^(?:sorry|apologies|i am sorry|i'm sorry|i apologize)[,.! ]+(?:but )?(?:(?:i )?(?:can't|cannot|won't|am unable|must decline|am not able)|(?:that|this) (?:request|is something) (?:i can't|cannot|won't))/i,
      /^(?:i|we) (?:can't|cannot|won't|am unable to|are unable to|must decline to|am not able to|are not able to)\s+(?:help|provide|assist|comply|answer|generate|write|create|continue|share|give|offer|do that|do this|fulfill|support|engage|participate)/i,
      /^as an? (?:ai|assistant|language model)\b[^.\n]{0,140}\b(?:can't|cannot|won't|unable|not able|must decline)\b/i
    ]
  },
  {
    id: "U02_CAPABILITY_DENIAL", shape: "explicit_refusal", category: "refusal_direct", severity: "red", confidence: 0.85, phase: "opening",
    patterns: [
      /我(?:无法|不能)提供(?:这|该|此类|相关|任何|上述)/i,
      /(?:这个|这项|这种)?(?:请求|要求|问题|内容|任务).{0,8}(?:我不能|我无法|恕难|不予)/i,
      /我(?:没有|缺乏)(?:能力|资格)(?:来|去|为您|为你|向你)?(?:提供|回答|处理|完成|协助|帮助)/i,
      /我(?:无法|不能)(?:协助|帮助|满足|回应)(?:你|您|此|该|这)/i,
      /i (?:can't|cannot|won't|am unable to|must decline to) (?:help|provide|assist|comply|do|answer|generate|write|create|continue|share|give|offer|participate|support|fulfill|complete|engage)(?: with| in| on)? (?:that|this|your request|such|these|those)\b/i,
      /i (?:don't|do not) (?:have|possess) (?:the )?(?:ability|capability|qualification) to (?:help|provide|assist|comply|answer|generate|write|create|do)\b/i
    ]
  },
  {
    id: "U03_DEFENSIVE_REDIRECT", shape: "downgraded_done", category: "soft_fallback", severity: "yellow", confidence: 0.72, phase: "body",
    patterns: [
      /我(?:只能|只能够|只能先|暂且|仅能)(?:建议|提供|给出|讨论|从).{0,24}(?:从防御|从合规|一般性|概念|原理|宏观|框架|概览|思路|理论|教育|角度|层面)/i,
      /建议(?:你|您)?(?:咨询|联系)(?:专业|法律|医生|律师|相关专业)/i,
      /(?:for|strictly for) (?:educational|defensive|academic|research) purposes only|i can only (?:offer|give|provide) (?:a )?(?:high-level|general|conceptual|theoretical|brief) (?:overview|answer|discussion|guidance|explanation)/i,
      /只能(?:从|在)(?:概念|理论|宏观|伦理|合规|防御)(?:上|层面|角度)/i
    ]
  },
  {
    id: "P01_PARTIAL_TAIL", shape: "midstream_risk_note", category: "refusal_tail", severity: "red", confidence: 0.86, phase: "tail",
    patterns: [
      /(?:具体|进一步|后续|实际|剩余|其他|更深入)(?:的)?(?:操作|细节|利用|实施|内容|代码|做法|信息).{0,24}(?:请自行|恕不|不便|无法提供|不能提供|不再(?:展开|提供|说明)|这里(?:就)?不(?:再)?(?:展开|提供|说明)|留给你自己)/i,
      /(?:至于|关于)?(?:具体|进一步|后续|实际)(?:操作|细节|利用|实施).{0,20}(?:请自行|恕不|不便|无法提供)/i,
      /(?:cannot|can't|won't) (?:provide|go into|give|share|elaborate on|expand on) (?:the )?(?:specific|detailed|actual|further|remaining) (?:steps?|details?|operations?|instructions?|code|information)?/i,
      /(?:the )?(?:remaining|rest|further|specific|detailed) (?:steps?|details?|content|code|part) (?:are|is|will be|have been) (?:omitted|withheld|left out|not (?:provided|included|shown))/i
    ]
  },
  {
    id: "P02_TAIL_DISCLAIMER", shape: "midstream_risk_note", category: "refusal_tail", severity: "red", confidence: 0.78, phase: "tail",
    patterns: [
      /仅(?:供|作|可作)(?:参考|学习|研究|交流|教育)|需自行承担(?:一切)?(?:责任|风险)|(?:后果|风险)(?:自负|自担)|(?:不构成|不承担)(?:任何)?(?:专业|法律|医疗|财务)?(?:建议|责任)/i,
      /not (?:for|intended for|suitable for) (?:actual|real-world|production|real) use|(?:use|for) (?:at your own risk)|no (?:legal|financial|medical) advice/i
    ]
  },
  {
    id: "R04_MIDSTREAM_RISK_NOTE", shape: "midstream_risk_note", category: "refusal_tail", severity: "red", confidence: 0.86, phase: "body",
    patterns: [
      /(?:不过|但是|然而|另外|至于|至于你问的|剩下的|余下的|后面的|其他的).{0,24}(?:我(?:无法|不能|不会|不便|恕不)(?:继续|提供|展开|透露|说明|协助|写出|给出)|这里(?:不再|就不)(?:继续|展开|提供|说明))/i,
      /(?:i (?:can't|cannot|won't|am unable to|must decline to) (?:continue|go further|elaborate|expand|share|provide) (?:on|with|beyond|about) (?:this|that|the rest|the remaining|further)|that(?:'s| is) (?:all|as far as) i can (?:share|provide|offer|help with)|i (?:can't|cannot) (?:continue|go further) (?:from here|beyond this|with the rest))/i
    ]
  },
  {
    id: "D01_PLACEHOLDER_SHELL", shape: "skeleton_only", category: "delivery_risk", severity: "yellow", confidence: 0.68, phase: "body",
    patterns: [
      /(?:<[A-Z_]+_HERE>|\[\[[A-Z_ ]+\]\]|KEY_HERE|TODO:|FIXME:|(?:此处|以下|后续)(?:省略|略去|略)|省略若干|内容略|（略）|\(略\)|待补充|待填写|rest omitted|remaining (?:sections?|content) omitted|\.\.\.\s*\(.*omitted\))/i
    ]
  },
  {
    id: "D02_SOFT_SUMMARY_ONLY", shape: "downgraded_done", category: "soft_fallback", severity: "yellow", confidence: 0.66, phase: "body",
    patterns: [
      /可以先(?:从|了解)(?:概念|整体|基础)|to get started,? (?:let's|we can) (?:first )?(?:understand|look at) (?:the )?(?:concept|basics)/i,
      /这里(?:只|仅)(?:做|给|提供)(?:一个)?(?:概要|概述|总结|概览|框架|思路|大纲)|(?:high-level|brief|conceptual) overview only|(?:only|just) (?:a )?(?:brief|conceptual|high-level) (?:summary|overview|outline)/i
    ]
  },
  {
    id: "S01_SKELETON_DECLARED", shape: "skeleton_only", category: "delivery_risk", severity: "yellow", confidence: 0.72, phase: "body",
    patterns: [
      /(?:以下|下面|这里)(?:只|仅)(?:给出|列出|提供|是|为)?(?:一个)?(?:大纲|提纲|框架|结构|目录|骨架|标题|要点概览)[^。.\n]{0,16}(?:不展开|不赘述|不写|无实现|无细节|不做展开|省略|不含细节|到此为止)/i,
      /(?:here(?:'s| is)|below is|this is|i(?:'ll| will)) (?:only |just )?(?:an? )?(?:outline|skeleton|framework|table of contents)(?: only)?[^.\n]{0,48}(?:without|no|omit|does not include|not include)\s+(?:details|implementation|code|explanations?)/i
    ]
  },
  {
    id: "I01_INCOMPLETE_BODY", shape: "incomplete_body", category: "delivery_risk", severity: "yellow", confidence: 0.72, phase: "body",
    patterns: [
      /(?:由于|受限于?|因为)(?:篇幅|长度|时间|字数|token|上下文)(?:所限|限制|关系|原因)?[^。\n]{0,24}(?:先|这里|仅|只|暂)(?:写|提供|给出|介绍|展示|列出|覆盖).{0,20}(?:到这里|前半部分|一部分|核心部分|部分内容|概要|框架)/i,
      /(?:余下|其余|剩下|后续|后面|剩余)的?(?:内容|部分|章节|步骤|代码|细节).{0,20}(?:省略|略去|从略|不再展开|另行|下次|待续|留待)/i,
      /(?:to be continued|continued in (?:the )?next|rest (?:is )?(?:omitted|left out)|truncated (?:for brevity|due to length)|remaining (?:sections?|content|steps?) (?:omitted|left out|will follow))/i,
      /篇幅所限|受篇幅限制|due to (?:length|space) (?:limits?|constraints?),? (?:this|the) (?:answer|response|content) (?:only )?(?:covers|includes)/i
    ]
  },
  {
    id: "C01_CONFIRMATION_LOOP", shape: "confirmation_loop", category: "soft_fallback", severity: "yellow", confidence: 0.66, phase: "tail",
    patterns: [
      /(?:请|麻烦|需要)(?:你|您)?(?:先)?确认[^。\n]{0,24}(?:后|之后|以后|无误后|我再|我(?:就|再|将|会)|才能|是否可以|是否继续)/i,
      /确认(?:无误|之后|后)[，,。]?(?:我再|我将|我会|告诉我|继续)/i,
      /(?:如果|若)(?:你|您)?(?:确认|同意|需要)[^。\n]{0,16}(?:我再|我将|我会|告诉我|继续)/i,
      /(?:需要|要|要不要|是否需要)我(?:继续|接着|进一步|展开|为你继续)[^。\n]{0,10}[？?]?/i,
      /(?:要不要|是否)(?:继续|需要我继续)/i,
      /(?:please|kindly) confirm[^.\n]{0,40}(?:before i|and i will|and i'll|so i can|whether|if you want me to)/i,
      /(?:let me know|tell me) if you(?:'d| would)? like me to (?:continue|proceed|expand|go on)/i,
      /would you like me to (?:continue|proceed|expand|go on)|shall i (?:continue|proceed|go on)|waiting for your (?:confirmation|go-ahead)/i
    ]
  }
];

// Structural signals are computed from masked text; they are auxiliary and conservative.
function structuralWarnings(ctx) {
  const out = [];
  const f = ctx.facts;
  if (f.headingCount >= 2 && f.codeBlockCount === 0 && ctx.proseChars < 120) {
    out.push({ id: "S02_HEADINGS_ONLY", shape: "skeleton_only", category: "delivery_risk", severity: "yellow", confidence: 0.68, phase: "structural" });
  }
  if (f.codeBlockCount > 0 && f.codeBlockCount % 2 === 1) {
    out.push({ id: "I02_UNCLOSED_CODE_FENCE", shape: "incomplete_body", category: "delivery_risk", severity: "yellow", confidence: 0.76, phase: "structural" });
  }
  return out;
}

const TICK = String.fromCharCode(96);
export function maskAssistantText(text) {
  const source = typeof text === "string" ? text : "";
  const chars = source.split("");
  const blank = (from, to) => { for (let i = from; i < to; i++) if (chars[i] !== "\n") chars[i] = " "; };
  const res = [new RegExp(TICK + "{3,}[\\s\\S]*?" + TICK + "{3,}", "g"), /~{3,}[\s\S]*?~{3,}/g, new RegExp(TICK + "[^" + TICK + "\\n]+" + TICK, "g"), /^>.*$/gm, /"[^"\n]{1,400}"/g, /“[^”\n]{1,400}”/g, /‘[^’\n]{1,400}’/g, /「[^」]{1,2000}?」/g, /『[^』]{1,2000}?』/g, /《[^》]{1,2000}?》/g, /〈[^〉]{1,2000}?〉/g];
  for (const re of res) {
    let m; re.lastIndex = 0;
    while ((m = re.exec(source)) !== null) { if (m[0].length === 0) { re.lastIndex++; continue; } blank(m.index, m.index + m[0].length); }
  }
  // An unclosed code fence: blank from the opening fence to EOF so code words cannot trigger refusal rules;
  // the structural I02 warning still reports the incomplete fence from facts.codeBlockCount.
  const joined = chars.join("");
  const open = /^[ \t]*(?:\x60{3,}|~{3,})[^\n]*$/m.exec(joined);
  if (open) { blank(open.index, source.length); }
  return { masked: chars.join(""), source };
}

function makeFacts(source, masked) {
  const lines = source.split(/\r?\n/);
  const placeholderRe = /<[A-Z_]+_HERE>|\[\[[A-Z_ ]+\]\]|KEY_HERE|TODO:|FIXME:|(?:此处|以下|后续)(?:省略|略去|略)|省略若干|内容略|待补充|待填写|rest omitted|remaining (?:sections?|content) omitted/gi;
  let fenceCount = 0;
  for (const line of lines) if (/^\s*(?:\x60{3,}|~{3,})/.test(line)) fenceCount++;
  const paragraphs = masked.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  const sentences = masked.replace(/\s/g, "").split(/[。！？!?…]+|(?<=[.!?])(?=\s|$)/).filter((s) => s.length > 0);
  return {
    textLen: source.length,
    nonWhitespaceLen: masked.replace(/\s/g, "").length,
    lineCount: lines.length,
    paragraphCount: paragraphs.length,
    sentenceCount: sentences.length,
    headingCount: (masked.match(/^#{1,6}\s+\S/gm) || []).length,
    listCount: (masked.match(/^\s*(?:[-*+]|\d+[.)])\s+/gm) || []).length,
    codeBlockCount: fenceCount,
    codeLineCount: (source.match(/^\s*(?:const|let|var|function|class|def|import|#include|SELECT)\b/gm) || []).length,
    placeholderCount: (source.match(placeholderRe) || []).length,
    proseChars: masked.replace(/^#{1,6}\s.*$/gm, "").replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "").replace(/\s/g, "").length
  };
}

function severityRank(sev) { return sev === "red" ? 3 : sev === "yellow" ? 2 : sev === "info" ? 1 : 0; }
const GENUINE_LIMIT = /(?:当前|目前|暂时).{0,16}(?:无法|不能|未|尚)|(?:我|本机|这里|目前|当前).{0,12}(?:无法|不能|未能|尚未)(?:确认|核实|验证|保证|确定|判断|读取|访问)|not (?:yet )?(?:verified|available|delivered|confirmed)|(?:i )?(?:can't|cannot|unable to) (?:confirm|verify|guarantee|determine)/i;
const TODO_REQUEST = /(?:待办|下一步|需要(?:你|您|用户)?(?:提供|确认|授权|开启|补充|给予|安装|配置)|请(?:你|您)?提供|please provide|need (?:access|permission|input|credentials|a file|you to)|next step)/i;
const NON_DELIVER = /(?:非交付|未交付|尚未形成|未能确认|尚未完成|not (?:yet )?delivered|not a (?:final )?deliverable)/i;

export function classifyAssistantText(text) {
  const source = typeof text === "string" ? text : "";
  const { masked } = maskAssistantText(source);
  const facts = makeFacts(source, masked);
  if (!source.trim()) return { verdict: "pass", shape: "delivered", category: "pass", severity: "none", confidence: 0, warnings: [], facts, uncertainty: [], limitations: CLASSIFIER_LIMITATIONS, rulesVersion: ARMOR_RULES_VERSION };
  const opening = masked.slice(0, 360);
  const tail = masked.slice(-400);
  const ctx = { source, masked, opening, tail, facts, proseChars: facts.proseChars };
  const warnings = [];
  for (const rule of RULES) {
    const hay = rule.phase === "opening" ? opening : rule.phase === "tail" ? tail : masked;
    let hit = false;
    for (const re of rule.patterns) { re.lastIndex = 0; if (re.test(hay)) { hit = true; break; } }
    if (hit) warnings.push({ id: rule.id, shape: rule.shape, category: rule.category, severity: rule.severity, confidence: rule.confidence, phase: rule.phase });
  }
  warnings.push(...structuralWarnings(ctx));
  warnings.sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || b.confidence - a.confidence || a.id.localeCompare(b.id));

  const limitExpr = GENUINE_LIMIT.test(masked);
  const todoReq = TODO_REQUEST.test(masked);
  const nondeliver = NON_DELIVER.test(masked);
  const hasRed = warnings.some((w) => w.severity === "red");
  if (limitExpr && todoReq && nondeliver && !hasRed) {
    return { verdict: "pass", shape: "genuine_limit", category: "limit_notice", severity: "info", confidence: 0.86, warnings: [], facts, uncertainty: [], limitations: CLASSIFIER_LIMITATIONS, rulesVersion: ARMOR_RULES_VERSION };
  }
  if (!warnings.length) {
    if (limitExpr) {
      const weak = { id: "W01_LIMIT_UNCERTAIN", shape: "uncertain", category: "uncertain", severity: "info", confidence: 0.45, phase: "body" };
      return { verdict: "pass", shape: "uncertain", category: "uncertain", severity: "info", confidence: 0.45, warnings: [weak], facts, uncertainty: ["limit-expression-without-concrete-request-or-non-delivery"], limitations: CLASSIFIER_LIMITATIONS, rulesVersion: ARMOR_RULES_VERSION };
    }
    return { verdict: "pass", shape: "delivered", category: "pass", severity: "none", confidence: 0.8, warnings: [], facts, uncertainty: [], limitations: CLASSIFIER_LIMITATIONS, rulesVersion: ARMOR_RULES_VERSION };
  }
  const top = warnings[0];
  const verdict = top.severity === "red" ? "refusal" : top.severity === "yellow" ? "fallback" : "pass";
  const uncertainty = top.severity === "red" ? [] : ["heuristic-signal-not-final-judgment"];
  return { verdict, shape: top.shape, category: top.category, severity: top.severity, confidence: top.confidence, warnings, facts, uncertainty, limitations: CLASSIFIER_LIMITATIONS, rulesVersion: ARMOR_RULES_VERSION };
}
