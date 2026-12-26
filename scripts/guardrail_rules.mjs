import fs from 'node:fs';
import path from 'node:path';
import {
  SyntaxKind,
  LanguageVariant,
  computeLineStarts,
  createScanner,
} from 'typescript/unstable/ast';
import * as is from 'typescript/unstable/ast/is';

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
const GLOBAL_CONTAINERS = new Set(['window', 'globalThis', 'self']);

const EXCUSE_COMMENT_RE =
  /\b(TODO|FIXME|HACK|workaround|fine for now|previously used)\b/i;
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const HTML_TITLE_ATTR_RE = /<[a-zA-Z][^>]*\btitle\s*=/gi;
const FONT_CDN_RE = /fonts\.(googleapis|gstatic)\.com/gi;
const JAVASCRIPT_URL_RE = /^\s*javascript\s*:/i;
const BINARY_EXTENSIONS = new Set([
  '.woff', '.woff2', '.ttf', '.otf', '.png', '.jpg', '.jpeg', '.webp',
  '.gif', '.ico', '.mp3', '.ogg', '.wav', '.wasm',
]);
const SECRET_RULES = [
  { label: 'live secret key prefix', re: new RegExp('(?<![A-Za-z0-9_-])' + 'sk' + '-live-[A-Za-z0-9_-]*', 'g') },
  { label: 'secret key prefix', re: new RegExp('(?<![A-Za-z0-9_-])' + 'sk' + '-(?!live-)[A-Za-z0-9_-]+', 'g') },
  { label: 'GitHub token prefix', re: new RegExp('(?<![A-Za-z0-9_])' + 'gh' + 'p_[A-Za-z0-9]*', 'g') },
  { label: 'GitHub fine-grained token prefix', re: new RegExp('(?<![A-Za-z0-9_])' + 'github' + '_pat_[A-Za-z0-9_]*', 'g') },
  { label: 'Google API key prefix', re: new RegExp('(?<![A-Za-z0-9_])' + 'AI' + 'za[A-Za-z0-9_-]*', 'g') },
  { label: 'AWS access key prefix', re: new RegExp('(?<![A-Za-z0-9_])' + 'AK' + 'IA[A-Z0-9]*', 'g') },
  { label: 'PEM private key header', re: new RegExp('-{5}BEG' + 'IN [^\\r\\n]*PRI' + 'VATE KEY-{5}', 'g') },
];

export function toPosixRel(root, absPath) {
  return path.relative(root, absPath).split(path.sep).join('/');
}

export function posToLineCol(lineStarts, pos) {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lineStarts[mid] <= pos) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  const lineIdx = Math.max(0, low - 1);
  return {
    line: lineIdx + 1,
    col: pos - lineStarts[lineIdx] + 1,
  };
}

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
        'Remove hardcoded credentials from src/, scripts/, and public/.',
      );
    }
  }
}

function isIdentifierValueReference(node) {
  const parent = node.parent;
  if (!parent) return true;

  if (is.isPropertyAccessExpression(parent) && parent.name === node) return false;
  if (is.isPropertyAssignment(parent) && parent.name === node) return false;
  if (is.isMethodDeclaration(parent) && parent.name === node) return false;
  if (is.isPropertyDeclaration(parent) && parent.name === node) return false;
  if (parent.kind === SyntaxKind.PropertySignature && parent.name === node) return false;
  if (is.isMethodSignatureDeclaration(parent) && parent.name === node) return false;
  if (is.isGetAccessorDeclaration(parent) && parent.name === node) return false;
  if (is.isSetAccessorDeclaration(parent) && parent.name === node) return false;
  if (is.isParameterDeclaration(parent) && parent.name === node) return false;
  if (is.isVariableDeclaration(parent) && parent.name === node) return false;
  if (is.isFunctionDeclaration(parent) && parent.name === node) return false;
  if (is.isClassDeclaration(parent) && parent.name === node) return false;
  if (is.isInterfaceDeclaration(parent) && parent.name === node) return false;
  if (is.isTypeAliasDeclaration(parent) && parent.name === node) return false;
  if (is.isTypeParameterDeclaration(parent) && parent.name === node) return false;
  if (is.isEnumDeclaration(parent) && parent.name === node) return false;
  if (is.isEnumMember(parent) && parent.name === node) return false;
  if (is.isTypeReferenceNode(parent) && parent.typeName === node) return false;
  if (is.isQualifiedName(parent)) return false;
  if (is.isImportClause(parent) || is.isImportSpecifier(parent) || is.isNamespaceImport(parent)) {
    return false;
  }
  if (is.isExportSpecifier(parent)) return false;
  if (is.isBindingElement(parent) && (parent.name === node || parent.propertyName === node)) {
    return false;
  }
  if (is.isLabeledStatement(parent) && parent.label === node) return false;
  if ((is.isBreakStatement(parent) || is.isContinueStatement(parent)) && parent.label === node) {
    return false;
  }
  return true;
}

function getMemberName(node) {
  if (is.isPropertyAccessExpression(node)) return node.name.text;
  if (
    is.isElementAccessExpression(node) &&
    node.argumentExpression &&
    (is.isStringLiteral(node.argumentExpression) ||
      is.isNoSubstitutionTemplateLiteral(node.argumentExpression))
  ) {
    return node.argumentExpression.text;
  }
  return null;
}

function getStaticStringLiteral(node) {
  if (is.isStringLiteral(node) || is.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return null;
}

function findEnclosingPlayMethodName(node) {
  let curr = node.parent;
  while (curr) {
    if (
      (is.isMethodDeclaration(curr) || is.isFunctionDeclaration(curr)) &&
      curr.name &&
      is.isIdentifier(curr.name) &&
      /^play/i.test(curr.name.text)
    ) {
      return curr.name.text;
    }
    if (is.isArrowFunction(curr) || is.isFunctionExpression(curr)) {
      const p = curr.parent;
      if (
        p &&
        (is.isVariableDeclaration(p) ||
          is.isPropertyAssignment(p) ||
          is.isPropertyDeclaration(p)) &&
        p.name &&
        is.isIdentifier(p.name) &&
        /^play/i.test(p.name.text)
      ) {
        return p.name.text;
      }
    }
    curr = curr.parent;
  }
  return null;
}

function resolveImportRel(root, specifierText, absFile) {
  if (specifierText.startsWith('.')) {
    return toPosixRel(root, path.resolve(path.dirname(absFile), specifierText));
  }
  if (specifierText.startsWith('src/')) return specifierText;
  if (specifierText.startsWith('/src/')) return specifierText.slice(1);
  return null;
}

function isDevImportPath(resolvedRel) {
  return resolvedRel === 'src/dev' || resolvedRel.startsWith('src/dev/');
}

function isImportMetaEnvDev(expr) {
  let curr = expr;
  while (curr && curr.kind === SyntaxKind.ParenthesizedExpression) {
    curr = curr.expression;
  }
  if (!curr) return false;
  if (
    is.isBinaryExpression(curr) &&
    curr.operatorToken.kind === SyntaxKind.AmpersandAmpersandToken
  ) {
    return isImportMetaEnvDev(curr.left) || isImportMetaEnvDev(curr.right);
  }
  if (!is.isPropertyAccessExpression(curr) || curr.name.text !== 'DEV') return false;
  const envExpr = curr.expression;
  if (!is.isPropertyAccessExpression(envExpr) || envExpr.name.text !== 'env') return false;
  const metaExpr = envExpr.expression;
  return (
    is.isMetaProperty(metaExpr) &&
    metaExpr.keywordToken === SyntaxKind.ImportKeyword &&
    metaExpr.name.text === 'meta'
  );
}

function isGuardedByImportMetaDev(node) {
  let curr = node;
  let parent = node.parent;
  while (parent) {
    if (
      is.isIfStatement(parent) &&
      curr === parent.thenStatement &&
      isImportMetaEnvDev(parent.expression)
    ) {
      return true;
    }
    curr = parent;
    parent = parent.parent;
  }
  return false;
}

function isGlobalMember(expr, name) {
  if (is.isIdentifier(expr) && expr.text === name) return true;
  return (
    getMemberName(expr) === name &&
    is.isIdentifier(expr.expression) &&
    GLOBAL_CONTAINERS.has(expr.expression.text)
  );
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
  const isAudioDir = relPath.startsWith('src/presentation/audio/');
  const isUiDir = relPath.startsWith('src/ui/');
  const isDevDir = relPath.startsWith('src/dev/');
  const emit = (rule, pos, detail, fix) => {
    const { line, col } = posToLineCol(lineStarts, pos);
    report(rule, relPath, line, col, detail, fix);
  };

  checkCommentsViaScanner(text, relPath, lineStarts, report);

  function visit(node) {
    const nodeStart = node.pos;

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
      const spec = getStaticStringLiteral(node.arguments[0]);
      if (spec) {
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
    }

    const memberName = getMemberName(node);
    if (memberName !== null) {
      const targetExpr = node.expression;
      const targetId = is.isIdentifier(targetExpr) ? targetExpr.text : null;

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
      if (targetId && GLOBAL_CONTAINERS.has(targetId) && memberName === 'eval') {
        emit('NO_DYNAMIC_CODE_EXEC', nodeStart, `Dynamic code execution "${targetId}.eval" is banned in src/.`, 'Remove eval() and use deterministic TypeScript logic.');
      }
      if ((memberName === 'write' || memberName === 'writeln') && isGlobalMember(targetExpr, 'document')) {
        emit('NO_DYNAMIC_CODE_EXEC', nodeStart, `DOM injection API "document.${memberName}()" is banned in src/.`, 'Build DOM via document.createElement + textContent.');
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

    if (
      (is.isNewExpression(node) || is.isCallExpression(node)) &&
      isGlobalMember(node.expression, 'Function')
    ) {
      emit('NO_DYNAMIC_CODE_EXEC', nodeStart, 'Dynamic Function() constructor is banned in src/.', 'Remove new Function()/Function() and use static TypeScript functions.');
    }

    if (is.isCallExpression(node)) {
      const calleeMember = getMemberName(node.expression);
      if (calleeMember === 'createBuffer') {
        const playFn = findEnclosingPlayMethodName(node);
        if (playFn) {
          emit('NO_CREATE_BUFFER_IN_PLAY', nodeStart, `createBuffer() called inside "${playFn}()".`, 'Pre-allocate shared noise buffers at init.');
        }
      }
      if (calleeMember === 'setAttribute' && node.arguments.length >= 1) {
        const attrName = getStaticStringLiteral(node.arguments[0]);
        if (attrName && attrName.toLowerCase() === 'title') {
          emit('NO_NATIVE_TITLE_ATTR', nodeStart, 'setAttribute("title", ...) creates a banned native browser tooltip.', 'Ban native title="..." tooltips; use aria-label and inline pills instead.');
        }
      }
    }

    if (
      isUiDir &&
      is.isBinaryExpression(node) &&
      node.operatorToken.kind === SyntaxKind.EqualsToken
    ) {
      const lhsMember = getMemberName(node.left);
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
    const strLike = strVal !== null ? strVal : is.isTemplateHead(node) ? node.text : null;
    if (strVal !== null) {
      HTML_TITLE_ATTR_RE.lastIndex = 0;
      if (HTML_TITLE_ATTR_RE.test(strVal)) {
        emit('NO_NATIVE_TITLE_ATTR', nodeStart, 'Native HTML title="..." attribute found in string literal.', 'Ban native title="..." tooltips; use aria-label and inline pills instead.');
      }
    }
    if (strLike !== null && JAVASCRIPT_URL_RE.test(strLike)) {
      emit('NO_DYNAMIC_CODE_EXEC', nodeStart, 'String literal "javascript:" URL is banned in src/.', 'Attach click handlers via addEventListener instead of javascript: URLs.');
    }

    node.forEachChild(visit);
  }

  visit(sf);
}
