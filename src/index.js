#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import * as fs from 'fs';
import * as path from 'path';
import * as glob from 'glob';

class UnrealCodeAnalyzer {
  constructor() {
    this.sourcePath = '';
    this.initialized = false;
  }

  isInitialized() {
    return this.initialized;
  }

  async initialize(sourcePath) {
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Source path does not exist: ${sourcePath}`);
    }
    this.sourcePath = sourcePath;
    this.initialized = true;
  }

  async analyzeClass(className) {
    const files = glob.sync('**/*.{h,cpp,hpp}', { cwd: this.sourcePath });
    
    for (const file of files) {
      const filePath = path.join(this.sourcePath, file);
      const content = fs.readFileSync(filePath, 'utf8');
      
      const classRegex = new RegExp(`class\\s+${className}\\s*[:{]`, 'g');
      const match = classRegex.exec(content);
      
      if (match) {
        const lineNumber = content.substring(0, match.index).split('\n').length;
        
        return {
          name: className,
          file: filePath,
          line: lineNumber,
          superclasses: [],
          interfaces: [],
          methods: [],
          properties: [],
          comments: []
        };
      }
    }

    throw new Error(`Class ${className} not found`);
  }

  async searchCode(query, filePattern = '*.{h,cpp}') {
    const matches = [];
    const files = glob.sync(`**/${filePattern}`, { cwd: this.sourcePath });
    
    const regex = new RegExp(query, 'gi');
    
    for (const file of files) {
      const filePath = path.join(this.sourcePath, file);
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split('\n');
      
      lines.forEach((line, index) => {
        const match = regex.exec(line);
        if (match) {
          matches.push({
            file: filePath,
            line: index + 1,
            column: match.index,
            match: match[0],
            context: line.trim()
          });
        }
        regex.lastIndex = 0;
      });
    }
    
    return { matches };
  }
}

class UnrealAnalyzerServer {
  constructor() {
    this.server = new Server(
      {
        name: 'unreal-analyzer',
        version: '0.1.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.analyzer = new UnrealCodeAnalyzer();
    this.setupToolHandlers();
    
    this.server.onerror = (error) => console.error('[MCP Error]', error);
    process.on('SIGINT', async () => {
      await this.server.close();
      process.exit(0);
    });
  }

  setupToolHandlers() {
    this.server.setRequestHandler('tools/list', async () => ({
      tools: [
        {
          name: 'set_unreal_path',
          description: 'Set the path to Unreal Engine source code',
          inputSchema: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'Absolute path to Unreal Engine source directory',
              },
            },
            required: ['path'],
          },
        },
        {
          name: 'analyze_class',
          description: 'Get detailed information about a C++ class',
          inputSchema: {
            type: 'object',
            properties: {
              className: {
                type: 'string',
                description: 'Name of the class to analyze',
              },
            },
            required: ['className'],
          },
        },
        {
          name: 'search_code',
          description: 'Search through code with context',
          inputSchema: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'Search query (supports regex)',
              },
              filePattern: {
                type: 'string',
                description: 'File pattern to search in (e.g. *.h, *.cpp)',
                default: '*.{h,cpp}',
              },
            },
            required: ['query'],
          },
        },
      ],
    }));

    this.server.setRequestHandler('tools/call', async (request) => {
      const { name, arguments: args } = request.params;

      if (!this.analyzer.isInitialized() && name !== 'set_unreal_path') {
        throw new Error('No codebase initialized. Use set_unreal_path first.');
      }

      switch (name) {
        case 'set_unreal_path':
          return this.handleSetUnrealPath(args);
        case 'analyze_class':
          return this.handleAnalyzeClass(args);
        case 'search_code':
          return this.handleSearchCode(args);
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    });
  }

  async handleSetUnrealPath(args) {
    try {
      await this.analyzer.initialize(args.path);
      return {
        content: [
          {
            type: 'text',
            text: `Successfully set Unreal Engine path to: ${args.path}`,
          },
        ],
      };
    } catch (error) {
      throw new Error(error.message || 'Failed to set Unreal Engine path');
    }
  }

  async handleAnalyzeClass(args) {
    try {
      const classInfo = await this.analyzer.analyzeClass(args.className);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(classInfo, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(error.message || 'Failed to analyze class');
    }
  }

  async handleSearchCode(args) {
    try {
      const results = await this.analyzer.searchCode(
        args.query,
        args.filePattern
      );
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(results, null, 2),
          },
        ],
      };
    } catch (error) {
      throw new Error(error.message || 'Failed to search code');
    }
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Unreal Engine Analyzer MCP server running on stdio');
  }
}

const server = new UnrealAnalyzerServer();
server.run().catch(console.error);