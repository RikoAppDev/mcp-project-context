import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs/promises";
import * as path from "path";

// Cesta k projektu, ktorý chcete analyzovať - nastavte cez environment variable alebo priamo tu
const PROJECT_PATH = process.env.PROJECT_PATH || "C:\\path\\to\\your\\project";

// Zoznam ignorovaných priečinkov
const IGNORED_DIRS = [
  "node_modules",
  ".git",
  ".idea",
  ".gradle",
  "build",
  ".next",
  "dist",
  "out",
  "__pycache__",
  ".venv",
  "venv",
];

// Zoznam binárnych/ignorovaných súborov
const IGNORED_EXTENSIONS = [
  ".jpg", ".jpeg", ".png", ".gif", ".ico", ".svg",
  ".pdf", ".zip", ".tar", ".gz",
  ".exe", ".dll", ".so", ".dylib",
  ".class", ".jar", ".apk", ".aab",
  ".lock", ".log",
];

const server = new Server(
  {
    name: "project-context-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Pomocná funkcia na rekurzívne získanie všetkých súborov
async function getFilesRecursively(
  dir: string,
  baseDir: string,
  maxDepth: number = 10,
  currentDepth: number = 0
): Promise<string[]> {
  if (currentDepth > maxDepth) return [];

  const files: string[] = [];
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = path.relative(baseDir, fullPath);

      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.includes(entry.name)) {
          const subFiles = await getFilesRecursively(fullPath, baseDir, maxDepth, currentDepth + 1);
          files.push(...subFiles);
        }
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (!IGNORED_EXTENSIONS.includes(ext)) {
          files.push(relativePath);
        }
      }
    }
  } catch (error) {
    // Ignorujeme chyby prístupu
  }
  return files;
}

// Pomocná funkcia na získanie štruktúry adresára
async function getDirectoryStructure(
  dir: string,
  baseDir: string,
  maxDepth: number = 5,
  currentDepth: number = 0,
  prefix: string = ""
): Promise<string> {
  if (currentDepth > maxDepth) return prefix + "...\n";

  let result = "";
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const sortedEntries = entries.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    });

    for (let i = 0; i < sortedEntries.length; i++) {
      const entry = sortedEntries[i];
      const isLast = i === sortedEntries.length - 1;
      const connector = isLast ? "└── " : "├── ";
      const newPrefix = prefix + (isLast ? "    " : "│   ");

      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.includes(entry.name)) {
          result += prefix + connector + entry.name + "/\n";
          const subStructure = await getDirectoryStructure(
            path.join(dir, entry.name),
            baseDir,
            maxDepth,
            currentDepth + 1,
            newPrefix
          );
          result += subStructure;
        }
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (!IGNORED_EXTENSIONS.includes(ext)) {
          result += prefix + connector + entry.name + "\n";
        }
      }
    }
  } catch (error) {
    result += prefix + "Error reading directory\n";
  }
  return result;
}

// Registrácia nástrojov
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "set_project_path",
      description: "Set the path to the project you want to analyze. Call this first before using other tools.",
      inputSchema: {
        type: "object",
        properties: {
          projectPath: {
            type: "string",
            description: "Absolute path to the project directory",
          },
        },
        required: ["projectPath"],
      },
    },
    {
      name: "get_project_structure",
      description: "Get the directory structure of the project as a tree view. Useful for understanding the project layout.",
      inputSchema: {
        type: "object",
        properties: {
          maxDepth: {
            type: "number",
            description: "Maximum depth to traverse (default: 5)",
          },
          subPath: {
            type: "string",
            description: "Optional subdirectory to start from",
          },
        },
        required: [],
      },
    },
    {
      name: "list_files",
      description: "List all files in the project (excluding binary files and common ignored directories like node_modules, .git, build, etc.)",
      inputSchema: {
        type: "object",
        properties: {
          subPath: {
            type: "string",
            description: "Optional subdirectory to list files from",
          },
          maxDepth: {
            type: "number",
            description: "Maximum depth to traverse (default: 10)",
          },
        },
        required: [],
      },
    },
    {
      name: "read_file",
      description: "Read the content of a specific file from the project",
      inputSchema: {
        type: "object",
        properties: {
          relativePath: {
            type: "string",
            description: "Path to the file relative to project root",
          },
        },
        required: ["relativePath"],
      },
    },
    {
      name: "read_multiple_files",
      description: "Read the content of multiple files at once",
      inputSchema: {
        type: "object",
        properties: {
          relativePaths: {
            type: "array",
            items: { type: "string" },
            description: "Array of file paths relative to project root",
          },
        },
        required: ["relativePaths"],
      },
    },
    {
      name: "search_in_files",
      description: "Search for a text pattern in all project files",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Text or regex pattern to search for",
          },
          filePattern: {
            type: "string",
            description: "Optional file extension filter (e.g., '.ts', '.kt', '.java')",
          },
          caseSensitive: {
            type: "boolean",
            description: "Whether search should be case sensitive (default: false)",
          },
        },
        required: ["query"],
      },
    },
    {
      name: "get_file_info",
      description: "Get metadata about a file (size, modification date, etc.)",
      inputSchema: {
        type: "object",
        properties: {
          relativePath: {
            type: "string",
            description: "Path to the file relative to project root",
          },
        },
        required: ["relativePath"],
      },
    },
    {
      name: "get_project_summary",
      description: "Get a summary of the project including file counts by type, important files (README, package.json, build.gradle, etc.)",
      inputSchema: {
        type: "object",
        properties: {},
        required: [],
      },
    },
  ],
}));

// Aktuálna cesta k projektu (môže byť zmenená cez set_project_path)
let currentProjectPath = PROJECT_PATH;

// Spracovanie volaní nástrojov
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "set_project_path": {
        const newPath = (args as { projectPath: string }).projectPath;
        // Overíme, či cesta existuje
        const stats = await fs.stat(newPath);
        if (!stats.isDirectory()) {
          throw new Error("Specified path is not a directory");
        }
        currentProjectPath = newPath;
        return {
          content: [
            {
              type: "text",
              text: `Project path set to: ${currentProjectPath}`,
            },
          ],
        };
      }

      case "get_project_structure": {
        const maxDepth = (args as { maxDepth?: number }).maxDepth || 5;
        const subPath = (args as { subPath?: string }).subPath || "";
        const targetPath = path.join(currentProjectPath, subPath);
        
        const structure = await getDirectoryStructure(targetPath, currentProjectPath, maxDepth);
        return {
          content: [
            {
              type: "text",
              text: `Project structure (${currentProjectPath}):\n\n${structure}`,
            },
          ],
        };
      }

      case "list_files": {
        const subPath = (args as { subPath?: string }).subPath || "";
        const maxDepth = (args as { maxDepth?: number }).maxDepth || 10;
        const targetPath = path.join(currentProjectPath, subPath);
        
        const files = await getFilesRecursively(targetPath, currentProjectPath, maxDepth);
        return {
          content: [
            {
              type: "text",
              text: `Files in project (${files.length} total):\n\n${files.join("\n")}`,
            },
          ],
        };
      }

      case "read_file": {
        const relativePath = (args as { relativePath: string }).relativePath;
        const filePath = path.join(currentProjectPath, relativePath);
        
        // Bezpečnostná kontrola - zabránime prístupu mimo projekt
        const resolvedPath = path.resolve(filePath);
        if (!resolvedPath.startsWith(path.resolve(currentProjectPath))) {
          throw new Error("Access denied: Cannot read files outside project directory");
        }
        
        const content = await fs.readFile(filePath, "utf-8");
        return {
          content: [
            {
              type: "text",
              text: `File: ${relativePath}\n\n${content}`,
            },
          ],
        };
      }

      case "read_multiple_files": {
        const relativePaths = (args as { relativePaths: string[] }).relativePaths;
        const results: string[] = [];
        
        for (const relativePath of relativePaths) {
          const filePath = path.join(currentProjectPath, relativePath);
          const resolvedPath = path.resolve(filePath);
          
          if (!resolvedPath.startsWith(path.resolve(currentProjectPath))) {
            results.push(`=== ${relativePath} ===\nAccess denied\n`);
            continue;
          }
          
          try {
            const content = await fs.readFile(filePath, "utf-8");
            results.push(`=== ${relativePath} ===\n${content}\n`);
          } catch (error) {
            results.push(`=== ${relativePath} ===\nError reading file: ${error}\n`);
          }
        }
        
        return {
          content: [
            {
              type: "text",
              text: results.join("\n"),
            },
          ],
        };
      }

      case "search_in_files": {
        const query = (args as { query: string }).query;
        const filePattern = (args as { filePattern?: string }).filePattern;
        const caseSensitive = (args as { caseSensitive?: boolean }).caseSensitive || false;
        
        const files = await getFilesRecursively(currentProjectPath, currentProjectPath);
        const filteredFiles = filePattern
          ? files.filter((f) => f.endsWith(filePattern))
          : files;
        
        const regex = new RegExp(query, caseSensitive ? "g" : "gi");
        const results: string[] = [];
        
        for (const file of filteredFiles) {
          try {
            const filePath = path.join(currentProjectPath, file);
            const content = await fs.readFile(filePath, "utf-8");
            const lines = content.split("\n");
            
            const matches: string[] = [];
            lines.forEach((line, index) => {
              if (regex.test(line)) {
                matches.push(`  Line ${index + 1}: ${line.trim().substring(0, 200)}`);
              }
              regex.lastIndex = 0; // Reset regex state
            });
            
            if (matches.length > 0) {
              results.push(`${file}:\n${matches.join("\n")}`);
            }
          } catch (error) {
            // Skip files that can't be read
          }
        }
        
        return {
          content: [
            {
              type: "text",
              text: results.length > 0
                ? `Search results for "${query}":\n\n${results.join("\n\n")}`
                : `No matches found for "${query}"`,
            },
          ],
        };
      }

      case "get_file_info": {
        const relativePath = (args as { relativePath: string }).relativePath;
        const filePath = path.join(currentProjectPath, relativePath);
        
        const stats = await fs.stat(filePath);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  path: relativePath,
                  size: stats.size,
                  sizeHuman: `${(stats.size / 1024).toFixed(2)} KB`,
                  created: stats.birthtime.toISOString(),
                  modified: stats.mtime.toISOString(),
                  isDirectory: stats.isDirectory(),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      case "get_project_summary": {
        const files = await getFilesRecursively(currentProjectPath, currentProjectPath);
        
        // Počítanie súborov podľa typu
        const filesByExtension: Record<string, number> = {};
        for (const file of files) {
          const ext = path.extname(file).toLowerCase() || "(no extension)";
          filesByExtension[ext] = (filesByExtension[ext] || 0) + 1;
        }
        
        // Hľadanie dôležitých súborov
        const importantFiles = [
          "README.md",
          "README.txt",
          "package.json",
          "build.gradle",
          "build.gradle.kts",
          "settings.gradle",
          "settings.gradle.kts",
          "pom.xml",
          "Cargo.toml",
          "pyproject.toml",
          "requirements.txt",
          "tsconfig.json",
          "AndroidManifest.xml",
          ".gitignore",
          "Dockerfile",
          "docker-compose.yml",
        ];
        
        const foundImportantFiles: string[] = [];
        for (const file of files) {
          const fileName = path.basename(file);
          if (importantFiles.includes(fileName)) {
            foundImportantFiles.push(file);
          }
        }
        
        // Detekcia typu projektu
        const projectTypes: string[] = [];
        if (files.some((f) => f.includes("build.gradle") || f.includes("build.gradle.kts"))) {
          projectTypes.push("Gradle (Android/Java/Kotlin)");
        }
        if (files.some((f) => f.includes("package.json"))) {
          projectTypes.push("Node.js/JavaScript");
        }
        if (files.some((f) => f.endsWith(".kt"))) {
          projectTypes.push("Kotlin");
        }
        if (files.some((f) => f.endsWith(".java"))) {
          projectTypes.push("Java");
        }
        if (files.some((f) => f.endsWith(".swift"))) {
          projectTypes.push("Swift/iOS");
        }
        if (files.some((f) => f.endsWith(".py"))) {
          projectTypes.push("Python");
        }
        if (files.some((f) => f.includes("AndroidManifest.xml"))) {
          projectTypes.push("Android");
        }
        
        const summary = {
          projectPath: currentProjectPath,
          totalFiles: files.length,
          detectedProjectTypes: projectTypes,
          filesByExtension: Object.fromEntries(
            Object.entries(filesByExtension).sort((a, b) => b[1] - a[1])
          ),
          importantFilesFound: foundImportantFiles,
        };
        
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(summary, null, 2),
            },
          ],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      content: [
        {
          type: "text",
          text: `Error: ${errorMessage}`,
        },
      ],
      isError: true,
    };
  }
});

// Spustenie servera
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Project Context MCP Server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
