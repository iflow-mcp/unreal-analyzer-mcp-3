#!/usr/bin/env node

import * as fs from 'fs';
import * as path from 'path';
import * as glob from 'glob';

class SimpleUnrealAnalyzer {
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

// Simple MCP implementation using stdio
class SimpleMCPServer {
  constructor() {
    this.analyzer = new SimpleUnrealAnalyzer();
    this.id = 0;
  }

  async handleRequest(request) {
    try {
      const { method, params, id } = request;
      
      if (method === 'initialize') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: {
              tools: {}
            },
            serverInfo: {
              name: 'unreal-analyzer',
              version: '0.1.0'
            }
          }
        };
      }

      if (method === 'tools/list') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: [
              {
                name: 'set_unreal_path',
                description: 'Set the path to Unreal Engine source code',
                inputSchema: {
                  type: 'object',
                  properties: {
                    path: { type: 'string' }
                  },
                  required: ['path']
                }
              },
              {
                name: 'analyze_class',
                description: 'Analyze a C++ class',
                inputSchema: {
                  type: 'object',
                  properties: {
                    className: { type: 'string' }
                  },
                  required: ['className']
                }
              },
              {
                name: 'search_code',
                description: 'Search code',
                inputSchema: {
                  type: 'object',
                  properties: {
                    query: { type: 'string' },
                    filePattern: { type: 'string' }
                  },
                  required: ['query']
                }
              }
            ]
          }
        };
      }

      if (method === 'tools/call') {
        const { name, arguments: args } = params;
        let result;

        switch (name) {
          case 'set_unreal_path':
            await this.analyzer.initialize(args.path);
            result = { content: [{ type: 'text', text: `Path set to: ${args.path}` }] };
            break;
          case 'analyze_class':
            const classInfo = await this.analyzer.analyzeClass(args.className);
            result = { content: [{ type: 'text', text: JSON.stringify(classInfo, null, 2) }] };
            break;
          case 'search_code':
            const searchResults = await this.analyzer.searchCode(args.query, args.filePattern);
            result = { content: [{ type: 'text', text: JSON.stringify(searchResults, null, 2) }] };
            break;
          default:
            throw new Error(`Unknown tool: ${name}`);
        }

        return {
          jsonrpc: '2.0',
          id,
          result
        };
      }

      throw new Error(`Unknown method: ${method}`);
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id: request.id,
        error: {
          code: -32000,
          message: error.message
        }
      };
    }
  }

  start() {
    process.stdin.setEncoding('utf8');
    process.stdin.on('readable', () => {
      let chunk;
      while (null !== (chunk = process.stdin.read())) {
        const lines = chunk.split('\n').filter(line => line.trim());
        for (const line of lines) {
          try {
            const request = JSON.parse(line);
            this.handleRequest(request).then(response => {
              process.stdout.write(JSON.stringify(response) + '\n');
            });
          } catch (error) {
            // Ignore invalid JSON
          }
        }
      }
    });

    console.error('Simple Unreal Analyzer MCP server running on stdio');
  }
}

const server = new SimpleMCPServer();
server.start();