import fs from 'node:fs';
import path from 'node:path';
import {
  SyntaxKind,
  LanguageVariant,
  computeLineStarts,
  createScanner,
} from 'typescript/unstable/ast';
import * as is from 'typescript/unstable/ast/is';
import {
  GLOBAL_CONTAINERS,
  evaluateStaticString,
  findEnclosingPlayMethodName,
  getBindingElementPropName,
  getMemberName,
  getStaticStringLiteral,
  isDevGlobPattern,
  isDevImportPath,
  isDocumentExpr,
  isGuardedByImportMetaDev,
  isIdentifierValueReference,
  isImportMetaExpr,
  isJavascriptUrl,
  posToLineCol,
  resolveImportRel,
  toPosixRel,
  unwrapParens,
} from './guardrail_ast_helpers.mjs';

export { posToLineCol, toPosixRel };

const BANNED_CORE_IMPORT_PREFIXES = [
  'src/presentation/',
  'src/ui/',
  'src/storage/',
];
const BANNED_CORE_GLOBALS = new Set([
  'window',
  'document',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
]);
const BANNED_TIMERS = new Set(['setTimeout', 'setInterval']);
const BANNED_HTML_PROPS = new Set([
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
]);
const BANNED_STORAGE = new Set(['localStorage', 'sessionStorage']);
const BANNED_AUDIO_GLOBALS = new Set(['AudioContext', 'webkitAudioContext']);
const BANNED_AUDIO_METHODS = new Set(['createOscillator', 'createBuffer']);

const EXCUSE_COMMENT_RE =
  /\b(TODO|FIXME|HACK|workaround|fine for now|previously used)\b/i;
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const HTML_TITLE_ATTR_RE = /<[a-zA-Z][^>]*\btitle\s*=/gi;
const FONT_CDN_RE = /fonts\.(googleapis|gstatic)\.com/gi;
const BINARY_EXTENSIONS = new Set([
  '.woff', '.woff2', '.ttf', '.otf', '.png', '.jpg', '.jpeg', '.webp',
  '.gif', '.ico', '.mp3', '.ogg', '.wav', '.wasm',
]);
const SECRET_RULES = [
  { label: 'live secret key prefix', re: new RegExp('(?<![A-Za-z0-9_-])' + 'sk' + '-live-[A-Za-z0-9_-]*', 'g') },
  { label: 'Stripe live secret key prefix', re: new RegExp('(?<![A-Za-z0-9_-])' + 'sk' + '_live_[A-Za-z0-9_-]*', 'g') },
  { label: 'Stripe test secret key prefix', re: new RegExp('(?<![A-Za-z0-9_-])' + 'sk' + '_test_[A-Za-z0-9_-]*', 'g') },
  { label: 'secret key prefix', re: new RegExp('(?<![A-Za-z0-9_-])' + 'sk' + '-(?!live-)[A-Za-z0-9_-]+', 'g') },
  { label: 'GitHub token prefix', re: new RegExp('(?<![A-Za-z0-9_])' + 'gh' + 'p_[A-Za-z0-9]*', 'g') },
  { label: 'GitHub fine-grained token prefix', re: new RegExp('(?<![A-Za-z0-9_])' + 'github' + '_pat_[A-Za-z0-9_]*', 'g') },
  { label: 'Google API key prefix', re: new RegExp('(?<![A-Za-z0-9_])' + 'AI' + 'za[A-Za-z0-9_-]*', 'g') },
  { label: 'AWS access key prefix', re: new RegExp('(?<![A-Za-z0-9_])' + 'AK' + 'IA[A-Z0-9]*', 'g') },
  { label: 'PEM private key header', re: new RegExp('-{5}BEG' + 'IN [^\\r\\n]*PRI' + 'VATE KEY-{5}', 'g') },
];

export function checkTextSurface(absPath, relPath, report) {
  const text = fs.readFileSync(absPath, 'utf8');
  const lineStarts = computeLineStarts(text);

  EMOJI_RE.lastIndex = 0;
  let match;
  while ((match = EMOJI_RE.exec(text)) !== null) {
    const { line, col } = posToLineCol(lineStarts, match.index);
    report(
      'NO_RAW_EMOJI',
      relPath,
      line,
      col,
      `Raw Unicode emoji "${match[0]}" found.`,
      'Replace raw Unicode emojis with 32-bit pixel/SVG icons.',
    );
  }

  FONT_CDN_RE.lastIndex = 0;
  while ((match = FONT_CDN_RE.exec(text)) !== null) {
    const { line, col } = posToLineCol(lineStarts, match.index);
    report(
      'NO_EXTERNAL_FONT_CDN',
      relPath,
      line,
      col,
      `External font CDN URL "${match[0]}" found.`,
      'Bundle offline .woff2 fonts in public/fonts/ and load via local @font-face.',
    );
  }

  if (relPath === 'index.html' || relPath.endsWith('.html')) {
    HTML_TITLE_ATTR_RE.lastIndex = 0;
    while ((match = HTML_TITLE_ATTR_RE.exec(text)) !== null) {
      const { line, col } = posToLineCol(lineStarts, match.index);
      report(
        'NO_NATIVE_TITLE_ATTR',
        relPath,
        line,
        col,
        'Native HTML title="..." attribute found.',
        'Ban native title="..." tooltips; use aria-label and inline pills instead.',
      );
    }
  }
}

export function checkSecretPrefixes(absPath, relPath, report) {
  if (BINARY_EXTENSIONS.has(path.extname(absPath).toLowerCase())) return;
  const text = fs.readFileSync(absPath, 'utf8');
  const lineStarts = computeLineStarts(text);
  for (const { label, re } of SECRET_RULES) {
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
      const { line, col } = posToLineCol(lineStarts, match.index);
      report(
        'NO_HARDCODED_SECRETS',
        relPath,
        line,
        col,
        `Hardcoded credential pattern (${label}) detected.`,
        'Remove hardcoded credentials from src/, scripts/, public/, tests/, index.html, and vite.config.ts.',
      );
    }
  }
}

function checkCoreImportSpecifier(root, specifierText, absFile, relPath, lineStarts, pos, report) {
  const resolvedRel = resolveImportRel(root, specifierText, absFile);
  if (!resolvedRel) return;

  for (const bannedPrefix of BANNED_CORE_IMPORT_PREFIXES) {
    if (
      resolvedRel === bannedPrefix.slice(0, -1) ||
      resolvedRel.startsWith(bannedPrefix)
    ) {
      const { line, col } = posToLineCol(lineStarts, pos);
      report(
        'CORE_LAYER_IMPORT',
        relPath,
        line,
        col,
        `Core module imports forbidden layer "${specifierText}" (${resolvedRel}).`,
        'Keep src/core/ 100% pure TypeScript. Emit a CombatEvent or pass a pure interface instead of importing presentation, ui, or storage.',
      );
    }
  }
}

function checkCommentsViaScanner(text, relPath, lineStarts, report) {
  const scanner = createScanner(false, LanguageVariant.Standard, text);
  while (scanner.scan() !== SyntaxKind.EndOfFile) {
    const token = scanner.getToken();
    if (
      token === SyntaxKind.SingleLineCommentTrivia ||
      token === SyntaxKind.MultiLineCommentTrivia
    ) {
      const commentText = scanner.getTokenText();
      const match = EXCUSE_COMMENT_RE.exec(commentText);
      if (match) {
        const { line, col } = posToLineCol(
          lineStarts,
          scanner.getTokenStart() + match.index,
        );
        report(
          'NO_EXCUSE_COMMENTS',
          relPath,
          line,
          col,
          `Banned excuse/changelog marker "${match[0]}" in comment.`,
          'Remove excuse/changelog comments (99% comment ban); fix the root cause or encode invariants as Vitest/fast-check tests.',
        );
      }
    }
  }
}

export function checkSourceFileAst(root, sf, absFile, report) {
  const relPath = toPosixRel(root, absFile);
  const text = sf.text;
  const lineStarts = computeLineStarts(text);
  const isCore = relPath.startsWith('src/core/');
  const isPresentation = relPath.startsWith('src/presentation/');
  const isRenderDir = relPath.startsWith('src/presentation/render/');
  const isAudioDir = relPath.startsWith('src/presentation/audio/');
  const isUiDir = relPath.startsWith('src/ui/');
  const isDevDir = relPath.startsWith('src/dev/');
  const emit = (rule, pos, detail, fix) => {
    const { line, col } = posToLineCol(lineStarts, pos);
    report(rule, relPath, line, col, detail, fix);
  };

  checkCommentsViaScanner(text, relPath, lineStarts, report);

  const constStrings = new Map();
  const documentAliases = new Set(['document']);

  function visit(node) {
    const nodeStart = node.pos;

    if (is.isVariableDeclaration(node) && node.initializer) {
      if (is.isIdentifier(node.name)) {
        const folded = evaluateStaticString(node.initializer, constStrings);
        if (folded !== null) {
          constStrings.set(node.name.text, folded);
        }
        if (isDocumentExpr(node.initializer, documentAliases, constStrings)) {
          documentAliases.add(node.name.text);
        }
      } else if (
        is.isObjectBindingPattern(node.name) &&
        isDocumentExpr(node.initializer, documentAliases, constStrings)
      ) {
        for (const el of node.name.elements) {
          const propName = getBindingElementPropName(el, constStrings);
          if (propName === 'write' || propName === 'writeln') {
            emit(
              'NO_DYNAMIC_CODE_EXEC',
              el.pos,
              `Destructuring "document.${propName}" is banned in src/.`,
              'Build DOM via document.createElement + textContent.',
            );
          }
        }
      }
    }

    if (
      (is.isImportDeclaration(node) || is.isExportDeclaration(node)) &&
      node.moduleSpecifier
    ) {
      const spec = getStaticStringLiteral(node.moduleSpecifier);
      if (spec) {
        if (isCore) {
          checkCoreImportSpecifier(root, spec, absFile, relPath, lineStarts, node.moduleSpecifier.pos, report);
        }
        if (!isDevDir) {
          const resolvedRel = resolveImportRel(root, spec, absFile);
          if (resolvedRel && isDevImportPath(resolvedRel)) {
            emit(
              'NO_PROD_DEVLAB_IMPORT',
              node.moduleSpecifier.pos,
              `Static import/export of "${spec}" (${resolvedRel}) leaks #devlab into production builds.`,
              'Load src/dev/** strictly via dynamic import(...) inside if (import.meta.env.DEV).',
            );
          }
        }
      }
    }

    if (
      is.isCallExpression(node) &&
      node.expression.kind === SyntaxKind.ImportKeyword &&
      node.arguments.length > 0
    ) {
      const spec = evaluateStaticString(node.arguments[0], constStrings);
      if (spec === null) {
        if (isCore) {
          emit('CORE_LAYER_IMPORT', nodeStart, 'Non-literal dynamic import() is banned inside src/core/.', 'Use static imports within src/core/ only.');
        }
        if (!isDevDir) {
          emit(
            'NO_PROD_DEVLAB_IMPORT',
            nodeStart,
            'Non-literal dynamic import() specifier cannot be statically verified for #devlab tree-shaking.',
            'Use a static string literal inside if (import.meta.env.DEV) for dev-only imports.',
          );
        }
      } else {
        if (isCore) {
          checkCoreImportSpecifier(root, spec, absFile, relPath, lineStarts, node.arguments[0].pos, report);
        }
        if (!isDevDir) {
          const resolvedRel = resolveImportRel(root, spec, absFile);
          if (resolvedRel && isDevImportPath(resolvedRel) && !isGuardedByImportMetaDev(node)) {
            emit(
              'NO_PROD_DEVLAB_IMPORT',
              nodeStart,
              `Dynamic import of "${spec}" (${resolvedRel}) is not guarded by if (import.meta.env.DEV).`,
              'Wrap dynamic import() of src/dev/** inside if (import.meta.env.DEV) so Vite strips #devlab from dist/.',
            );
          }
        }
      }
    }

    if (is.isCallExpression(node) && !isDevDir) {
      const calleeMember = getMemberName(node.expression, constStrings);
      if (
        (calleeMember === 'glob' || calleeMember === 'globEager') &&
        (is.isPropertyAccessExpression(node.expression) ||
          is.isElementAccessExpression(node.expression)) &&
        isImportMetaExpr(node.expression.expression)
      ) {
        const firstArg = node.arguments[0];
        const patternNodes =
          firstArg && is.isArrayLiteralExpression(firstArg)
            ? firstArg.elements
            : firstArg
              ? [firstArg]
              : [];
        for (const patNode of patternNodes) {
          const pat = evaluateStaticString(patNode, constStrings);
          if (pat === null || isDevGlobPattern(pat)) {
            emit(
              'NO_PROD_DEVLAB_IMPORT',
              nodeStart,
              `import.meta.${calleeMember}() targeting dev or non-literal glob leaks #devlab into production.`,
              'Load src/dev/** strictly via static dynamic import() inside if (import.meta.env.DEV).',
            );
            break;
          }
        }
      }
    }

    if (is.isIdentifier(node) && isIdentifierValueReference(node)) {
      const name = node.text;
      if (isCore && BANNED_CORE_GLOBALS.has(name)) {
        emit('CORE_IMPURE_GLOBAL', nodeStart, `Impure global "${name}" referenced inside src/core/.`, 'Use SeededRng, pure clock.step(nowMs), or emit a CombatEvent.');
      } else if (BANNED_TIMERS.has(name)) {
        emit('NO_RAW_TIMERS', nodeStart, `Raw timer "${name}" referenced in product code.`, 'Schedule through MasterClock or ActionScript.');
      }
      if (BANNED_STORAGE.has(name)) {
        emit('NO_WEB_STORAGE', nodeStart, `Direct Web Storage "${name}" referenced.`, 'Persist exclusively through SaveService.');
      }
      if (!isAudioDir && BANNED_AUDIO_GLOBALS.has(name)) {
        emit('AUDIO_API_CONFINEMENT', nodeStart, `Direct "${name}" referenced outside src/presentation/audio/.`, 'Route SFX through AudioDirector or plinkfx.');
      }
      if (name === 'eval') {
        emit('NO_DYNAMIC_CODE_EXEC', nodeStart, 'Direct eval() dynamic code execution is banned in src/.', 'Remove eval() and use deterministic TypeScript logic.');
      }
      if (name === 'Function') {
        emit('NO_DYNAMIC_CODE_EXEC', nodeStart, 'Dynamic Function constructor reference is banned in src/.', 'Remove Function/new Function() and use static TypeScript functions.');
      }
    }

    const memberName = getMemberName(node, constStrings);
    if (memberName !== null) {
      const targetExpr = node.expression;
      const unwrappedTarget = unwrapParens(targetExpr);
      const targetId = unwrappedTarget && is.isIdentifier(unwrappedTarget) ? unwrappedTarget.text : null;

      if (isCore && targetId === 'Math' && memberName === 'random') {
        emit('CORE_IMPURE_GLOBAL', nodeStart, 'Math.random() is banned inside src/core/.', 'Use SeededRng, pure clock.step(nowMs), or emit a CombatEvent.');
      }
      if (isCore && targetId && GLOBAL_CONTAINERS.has(targetId) && BANNED_CORE_GLOBALS.has(memberName)) {
        emit('CORE_IMPURE_GLOBAL', nodeStart, `Impure global "${targetId}.${memberName}" referenced inside src/core/.`, 'Use SeededRng, pure clock.step(nowMs), or emit a CombatEvent.');
      }
      if (targetId && GLOBAL_CONTAINERS.has(targetId) && BANNED_TIMERS.has(memberName)) {
        emit('NO_RAW_TIMERS', nodeStart, `Raw timer "${targetId}.${memberName}" referenced in product code.`, 'Schedule through MasterClock or ActionScript.');
      }
      if (targetId && GLOBAL_CONTAINERS.has(targetId) && BANNED_STORAGE.has(memberName)) {
        emit('NO_WEB_STORAGE', nodeStart, `Direct Web Storage "${targetId}.${memberName}" referenced.`, 'Persist exclusively through SaveService.');
      }
      if (isPresentation && targetId === 'Math' && memberName === 'round') {
        emit('NO_MATH_ROUND_IN_PRESENTATION', nodeStart, 'Math.round() is banned in src/presentation/.', 'Keep floats in simulation; use snapPx(pos) from compositor.ts strictly at final draw calls.');
      }
      if (BANNED_HTML_PROPS.has(memberName)) {
        emit('NO_UNSAFE_HTML', nodeStart, `Unsafe HTML API ".${memberName}" used.`, 'Build DOM via document.createElement + textContent.');
      }
      if (targetId && GLOBAL_CONTAINERS.has(targetId) && (memberName === 'eval' || memberName === 'Function')) {
        emit('NO_DYNAMIC_CODE_EXEC', nodeStart, `Dynamic code execution "${targetId}.${memberName}" is banned in src/.`, 'Remove eval()/Function() and use deterministic TypeScript logic.');
      }
      if (
        (memberName === 'write' || memberName === 'writeln') &&
        isDocumentExpr(targetExpr, documentAliases, constStrings)
      ) {
        emit('NO_DYNAMIC_CODE_EXEC', nodeStart, `DOM injection API "document.${memberName}()" is banned in src/.`, 'Build DOM via document.createElement + textContent.');
      }
      if (
        memberName === 'constructor' &&
        unwrappedTarget &&
        (is.isArrowFunction(unwrappedTarget) ||
          is.isFunctionExpression(unwrappedTarget) ||
          (node.parent &&
            (is.isCallExpression(node.parent) || is.isNewExpression(node.parent)) &&
            node.parent.expression === node))
      ) {
        emit('NO_DYNAMIC_CODE_EXEC', nodeStart, 'Function ".constructor" dynamic code execution bypass is banned in src/.', 'Remove dynamic Function/AsyncFunction constructor access.');
      }
      if (!isAudioDir) {
        if (BANNED_AUDIO_METHODS.has(memberName)) {
          emit('AUDIO_API_CONFINEMENT', nodeStart, `Direct Web Audio method ".${memberName}()" used outside src/presentation/audio/.`, 'Route SFX through AudioDirector or plinkfx.');
        }
        if (targetId && GLOBAL_CONTAINERS.has(targetId) && BANNED_AUDIO_GLOBALS.has(memberName)) {
          emit('AUDIO_API_CONFINEMENT', nodeStart, `Direct "${targetId}.${memberName}" used outside src/presentation/audio/.`, 'Route SFX through AudioDirector or plinkfx.');
        }
      }
    }

    if (is.isCallExpression(node)) {
      const calleeMember = getMemberName(node.expression, constStrings);
      if (calleeMember === 'createBuffer') {
        const playFn = findEnclosingPlayMethodName(node);
        if (playFn) {
          emit('NO_CREATE_BUFFER_IN_PLAY', nodeStart, `createBuffer() called inside "${playFn}()".`, 'Pre-allocate shared noise buffers at init.');
        }
      }
      if (calleeMember === 'setAttribute' && node.arguments.length >= 1) {
        const attrName = evaluateStaticString(node.arguments[0], constStrings);
        if (attrName && attrName.toLowerCase() === 'title') {
          emit('NO_NATIVE_TITLE_ATTR', nodeStart, 'setAttribute("title", ...) creates a banned native browser tooltip.', 'Ban native title="..." tooltips; use aria-label and inline pills instead.');
        }
      }
      if (isRenderDir && calleeMember === 'scale') {
        emit(
          'NO_CTX_SCALE_ON_BUFFERS',
          nodeStart,
          'Canvas 2D ".scale()" call is banned inside src/presentation/render/.',
          'Paint directly at native 640x360 coordinates via pixel_grid.ts (toPx/toSize/toPxSpan) with zero fractional ctx.scale.',
        );
      }
    }

    if (
      isPresentation &&
      is.isBinaryExpression(node) &&
      (node.operatorToken.kind === SyntaxKind.EqualsToken ||
        node.operatorToken.kind === SyntaxKind.PlusEqualsToken ||
        node.operatorToken.kind === SyntaxKind.AsteriskEqualsToken)
    ) {
      const lhsMember = getMemberName(node.left, constStrings);
      if (lhsMember === 'shadowBlur') {
        emit(
          'NO_SHADOW_BLUR',
          nodeStart,
          'Canvas ".shadowBlur" assignment is banned in src/presentation/.',
          'Preserve crisp native 640x360 pixels using quantized lightBuf glow rings instead of ctx.shadowBlur.',
        );
      }
    }

    if (
      isUiDir &&
      is.isBinaryExpression(node) &&
      node.operatorToken.kind === SyntaxKind.EqualsToken
    ) {
      const lhsMember = getMemberName(node.left, constStrings);
      if (lhsMember === 'title') {
        const lhsTarget =
          is.isPropertyAccessExpression(node.left) || is.isElementAccessExpression(node.left)
            ? node.left.expression
            : null;
        const isDocTitle = lhsTarget && is.isIdentifier(lhsTarget) && lhsTarget.text === 'document';
        if (!isDocTitle) {
          emit('NO_NATIVE_TITLE_ATTR', nodeStart, 'Assigning ".title = ..." in src/ui/ creates a banned native tooltip.', 'Ban native title="..." tooltips; use aria-label and inline pills instead.');
        }
      }
    }

    const strVal = getStaticStringLiteral(node);
    const isTopConcat =
      is.isBinaryExpression(node) &&
      node.operatorToken.kind === SyntaxKind.PlusToken &&
      !(
        node.parent &&
        is.isBinaryExpression(node.parent) &&
        node.parent.operatorToken.kind === SyntaxKind.PlusToken
      );
    const foldedStr =
      strVal !== null
        ? strVal
        : is.isTemplateHead(node)
          ? node.text
          : is.isTemplateExpression(node) || isTopConcat
            ? evaluateStaticString(node, constStrings)
            : null;
    if (strVal !== null) {
      HTML_TITLE_ATTR_RE.lastIndex = 0;
      if (HTML_TITLE_ATTR_RE.test(strVal)) {
        emit('NO_NATIVE_TITLE_ATTR', nodeStart, 'Native HTML title="..." attribute found in string literal.', 'Ban native title="..." tooltips; use aria-label and inline pills instead.');
      }
    }
    if (foldedStr !== null && isJavascriptUrl(foldedStr)) {
      emit('NO_DYNAMIC_CODE_EXEC', nodeStart, 'String literal "javascript:" URL is banned in src/.', 'Attach click handlers via addEventListener instead of javascript: URLs.');
    }

    node.forEachChild(visit);
  }

  visit(sf);
}
