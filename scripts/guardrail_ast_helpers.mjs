import path from 'node:path';
import { SyntaxKind } from 'typescript/unstable/ast';
import * as is from 'typescript/unstable/ast/is';

export const GLOBAL_CONTAINERS = new Set(['window', 'globalThis', 'self']);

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

export function isIdentifierValueReference(node) {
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
  if (is.isBindingElement(parent)) {
    if (parent.parent && is.isObjectBindingPattern(parent.parent)) {
      if (parent.propertyName === node) return true;
      if (!parent.propertyName && parent.name === node) return true;
    }
    if (parent.name === node) return false;
  }
  if (is.isLabeledStatement(parent) && parent.label === node) return false;
  if ((is.isBreakStatement(parent) || is.isContinueStatement(parent)) && parent.label === node) {
    return false;
  }
  return true;
}

export function unwrapParens(expr) {
  let curr = expr;
  while (curr && curr.kind === SyntaxKind.ParenthesizedExpression) {
    curr = curr.expression;
  }
  return curr;
}

export function evaluateStaticString(node, constStrings) {
  const curr = unwrapParens(node);
  if (!curr) return null;
  if (is.isStringLiteral(curr) || is.isNoSubstitutionTemplateLiteral(curr)) {
    return curr.text;
  }
  if (is.isIdentifier(curr) && constStrings && constStrings.has(curr.text)) {
    return constStrings.get(curr.text);
  }
  if (is.isBinaryExpression(curr) && curr.operatorToken.kind === SyntaxKind.PlusToken) {
    const left = evaluateStaticString(curr.left, constStrings);
    const right = evaluateStaticString(curr.right, constStrings);
    return left !== null && right !== null ? left + right : null;
  }
  if (is.isTemplateExpression(curr)) {
    let acc = curr.head.text;
    for (const span of curr.templateSpans) {
      const part = evaluateStaticString(span.expression, constStrings);
      if (part === null) return null;
      acc += part + span.literal.text;
    }
    return acc;
  }
  return null;
}

export function getMemberName(node, constStrings) {
  if (is.isPropertyAccessExpression(node)) return node.name.text;
  if (is.isElementAccessExpression(node) && node.argumentExpression) {
    return evaluateStaticString(node.argumentExpression, constStrings);
  }
  return null;
}

export function getStaticStringLiteral(node) {
  if (is.isStringLiteral(node) || is.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return null;
}

export function isJavascriptUrl(str) {
  return str.replace(/[\u0000-\u0020]+/g, '').toLowerCase().startsWith('javascript:');
}

export function isImportMetaExpr(expr) {
  const curr = unwrapParens(expr);
  return (
    curr !== undefined &&
    is.isMetaProperty(curr) &&
    curr.keywordToken === SyntaxKind.ImportKeyword &&
    curr.name.text === 'meta'
  );
}

export function findEnclosingPlayMethodName(node) {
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

export function resolveImportRel(root, specifierText, absFile) {
  if (specifierText.startsWith('.')) {
    return toPosixRel(root, path.resolve(path.dirname(absFile), specifierText));
  }
  if (specifierText.startsWith('src/')) return specifierText;
  if (specifierText.startsWith('/src/')) return specifierText.slice(1);
  return null;
}

export function isDevImportPath(resolvedRel) {
  return resolvedRel === 'src/dev' || resolvedRel.startsWith('src/dev/');
}

export function isImportMetaEnvDev(expr) {
  const curr = unwrapParens(expr);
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
  return isImportMetaExpr(envExpr.expression);
}

export function isGuardedByImportMetaDev(node) {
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

export function isGlobalMember(expr, name, constStrings) {
  const curr = unwrapParens(expr);
  if (!curr) return false;
  if (is.isIdentifier(curr) && curr.text === name) return true;
  return (
    getMemberName(curr, constStrings) === name &&
    is.isIdentifier(curr.expression) &&
    GLOBAL_CONTAINERS.has(curr.expression.text)
  );
}

export function isDocumentExpr(expr, documentAliases, constStrings) {
  const curr = unwrapParens(expr);
  if (!curr) return false;
  if (isGlobalMember(curr, 'document', constStrings)) return true;
  return is.isIdentifier(curr) && documentAliases.has(curr.text);
}

export function getBindingElementPropName(el, constStrings) {
  if (el.propertyName) {
    if (is.isIdentifier(el.propertyName)) return el.propertyName.text;
    if (is.isStringLiteral(el.propertyName)) return el.propertyName.text;
    if (el.propertyName.kind === SyntaxKind.ComputedPropertyName) {
      return evaluateStaticString(el.propertyName.expression, constStrings);
    }
    return null;
  }
  return is.isIdentifier(el.name) ? el.name.text : null;
}

export function isDevGlobPattern(pat) {
  return /(?:^|\/)dev(?:\/|$|\*)/i.test(pat.replace(/^\.\//, ''));
}
