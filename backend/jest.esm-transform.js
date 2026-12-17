const ts = require('typescript');

// @nestjs v12 packages are ESM-only and some use import.meta.url, which
// TypeScript does not rewrite to CommonJS. Patch it before transpiling.
module.exports = {
  process(sourceText, sourcePath) {
    const patched = sourceText.replace(
      /\bimport\.meta\.url\b/g,
      "require('url').pathToFileURL(__filename).href",
    );

    return {
      code: ts.transpileModule(patched, {
        fileName: sourcePath,
        compilerOptions: {
          allowJs: true,
          esModuleInterop: true,
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
    };
  },
};
