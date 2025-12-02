/**
 * Created by Ayelet Technology Private Limited
 */

import * as fs from 'fs';
import * as path from 'path';
import * as glob from 'glob';

interface ClassInfo {
  name: string;
  file: string;
  line: number;
  superclasses: string[];
  interfaces: string[];
  methods: MethodInfo[];
  properties: PropertyInfo[];
  comments: string[];
}

interface MethodInfo {
  name: string;
  returnType: string;
  parameters: ParameterInfo[];
  isVirtual: boolean;
  isOverride: boolean;
  visibility: 'public' | 'protected' | 'private';
  comments: string[];
  line: number;
}

interface ParameterInfo {
  name: string;
  type: string;
  defaultValue?: string;
}

interface PropertyInfo {
  name: string;
  type: string;
  visibility: 'public' | 'protected' | 'private';
  comments: string[];
  line: number;
}

interface CodeReference {
  file: string;
  line: number;
  column: number;
  context: string;
}

interface SearchResult {
  file: string;
  line: number;
  column: number;
  match: string;
  context: string;
}

interface SubsystemInfo {
  name: string;
  description: string;
  coreClasses: string[];
  keyFeatures: string[];
  commonUseCases: string[];
}

interface ApiReference {
  className: string;
  description: string;
  module: string;
  category: 'Object' | 'Actor' | 'Structure' | 'Component' | 'Miscellaneous';
  syntax: string;
  examples: string[];
  remarks: string[];
}

interface LearningResource {
  title: string;
  url: string;
  type: 'documentation' | 'tutorial' | 'example';
}

interface ApiQueryResult {
  reference: ApiReference;
  learningResources: LearningResource[];
  relevance: number;
}

interface PatternMatch {
  pattern: UnrealPattern;
  file: string;
  line: number;
  context: string;
  suggestedImprovements?: string[];
}

interface UnrealPattern {
  name: string;
  description: string;
  regex: RegExp;
  bestPractices: string[];
  examples: string[];
  documentation: string;
}

export class UnrealCodeAnalyzer {
  private sourcePath: string = '';
  private initialized: boolean = false;
  private classCache: Map<string, ClassInfo> = new Map();
  private apiCache: Map<string, ApiReference[]> = new Map();

  private unrealPatterns: UnrealPattern[] = [
    {
      name: 'UPROPERTY Macro',
      description: 'Property declaration for Unreal reflection system',
      regex: /UPROPERTY\s*\([^)]*\)\s*\w+\s+\w+;/g,
      bestPractices: [
        'Use appropriate specifiers (EditAnywhere, BlueprintReadWrite)',
        'Consider replication needs (Replicated, ReplicatedUsing)',
        'Group related properties with categories'
      ],
      examples: [
        'UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Combat")\nfloat Health;'
      ],
      documentation: 'https://docs.unrealengine.com/5.0/en-US/unreal-engine-uproperty-specifier-reference/'
    },
    {
      name: 'UFUNCTION Macro',
      description: 'Function declaration for Unreal reflection system',
      regex: /UFUNCTION\s*\([^)]*\)\s*\w+\s+\w+\s*\([^)]*\)/g,
      bestPractices: [
        'Use BlueprintCallable for functions that can be called from Blueprints',
        'Use BlueprintPure for functions without side effects',
        'Add categories and tooltips for better organization'
      ],
      examples: [
        'UFUNCTION(BlueprintCallable, Category = "Combat")\nvoid TakeDamage(float DamageAmount);'
      ],
      documentation: 'https://docs.unrealengine.com/5.0/en-US/ufunctions-in-unreal-engine/'
    }
  ];

  isInitialized(): boolean {
    return this.initialized;
  }

  async initialize(sourcePath: string): Promise<void> {
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Source path does not exist: ${sourcePath}`);
    }

    this.sourcePath = sourcePath;
    this.initialized = true;
    this.classCache.clear();
  }

  async initializeCustomCodebase(sourcePath: string): Promise<void> {
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Custom codebase path does not exist: ${sourcePath}`);
    }

    this.sourcePath = sourcePath;
    this.initialized = true;
    this.classCache.clear();
  }

  async analyzeClass(className: string): Promise<ClassInfo> {
    if (this.classCache.has(className)) {
      return this.classCache.get(className)!;
    }

    const files = glob.sync('**/*.{h,cpp,hpp}', { cwd: this.sourcePath });
    
    for (const file of files) {
      const filePath = path.join(this.sourcePath, file);
      const content = fs.readFileSync(filePath, 'utf8');
      
      // Simple regex-based class detection
      const classRegex = new RegExp(`class\\s+${className}\\s*[:{]`, 'g');
      const match = classRegex.exec(content);
      
      if (match) {
        const lines = content.split('\n');
        const lineNumber = content.substring(0, match.index).split('\n').length;
        
        const classInfo: ClassInfo = {
          name: className,
          file: filePath,
          line: lineNumber,
          superclasses: this.extractSuperclasses(content, className),
          interfaces: [],
          methods: this.extractMethods(content),
          properties: this.extractProperties(content),
          comments: []
        };

        this.classCache.set(className, classInfo);
        return classInfo;
      }
    }

    throw new Error(`Class ${className} not found`);
  }

  private extractSuperclasses(content: string, className: string): string[] {
    const inheritanceRegex = new RegExp(`class\\s+${className}\\s*:\\s*([^{]+)`, 'g');
    const match = inheritanceRegex.exec(content);
    
    if (match) {
      return match[1]
        .split(',')
        .map(s => s.trim().replace(/^(public|protected|private)\s+/, ''))
        .filter(s => s.length > 0);
    }
    
    return [];
  }

  private extractMethods(content: string): MethodInfo[] {
    const methods: MethodInfo[] = [];
    const methodRegex = /(\w+)\s+(\w+)\s*\([^)]*\)\s*[;{]/g;
    let match;

    while ((match = methodRegex.exec(content)) !== null) {
      const lineNumber = content.substring(0, match.index).split('\n').length;
      methods.push({
        name: match[2],
        returnType: match[1],
        parameters: [],
        isVirtual: false,
        isOverride: false,
        visibility: 'public',
        comments: [],
        line: lineNumber
      });
    }

    return methods;
  }

  private extractProperties(content: string): PropertyInfo[] {
    const properties: PropertyInfo[] = [];
    const propertyRegex = /(\w+)\s+(\w+)\s*;/g;
    let match;

    while ((match = propertyRegex.exec(content)) !== null) {
      const lineNumber = content.substring(0, match.index).split('\n').length;
      properties.push({
        name: match[2],
        type: match[1],
        visibility: 'public',
        comments: [],
        line: lineNumber
      });
    }

    return properties;
  }

  async findClassHierarchy(className: string, includeImplementedInterfaces: boolean = true): Promise<any> {
    const classInfo = await this.analyzeClass(className);
    
    return {
      class: className,
      inheritsFrom: classInfo.superclasses[0] || null,
      interfaces: classInfo.interfaces,
      hierarchy: await this.buildHierarchy(className)
    };
  }

  private async buildHierarchy(className: string): Promise<string[]> {
    const hierarchy = [className];
    
    try {
      const classInfo = await this.analyzeClass(className);
      if (classInfo.superclasses.length > 0) {
        const parentHierarchy = await this.buildHierarchy(classInfo.superclasses[0]);
        hierarchy.push(...parentHierarchy.slice(1));
      }
    } catch (error) {
      // Parent class not found, stop here
    }
    
    return hierarchy;
  }

  async findReferences(identifier: string, type?: string): Promise<{ references: CodeReference[] }> {
    const references: CodeReference[] = [];
    const files = glob.sync('**/*.{h,cpp,hpp}', { cwd: this.sourcePath });
    
    for (const file of files) {
      const filePath = path.join(this.sourcePath, file);
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split('\n');
      
      lines.forEach((line, index) => {
        if (line.includes(identifier)) {
          references.push({
            file: filePath,
            line: index + 1,
            column: line.indexOf(identifier),
            context: line.trim()
          });
        }
      });
    }
    
    return { references };
  }

  async searchCode(query: string, filePattern: string = '*.{h,cpp}', includeComments: boolean = true): Promise<{ matches: SearchResult[] }> {
    const matches: SearchResult[] = [];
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
        regex.lastIndex = 0; // Reset regex for next line
      });
    }
    
    return { matches };
  }

  async detectPatterns(content: string, filePath: string): Promise<PatternMatch[]> {
    const matches: PatternMatch[] = [];
    
    for (const pattern of this.unrealPatterns) {
      let match;
      while ((match = pattern.regex.exec(content)) !== null) {
        const lineNumber = content.substring(0, match.index).split('\n').length;
        const lines = content.split('\n');
        const context = lines[lineNumber - 1] || '';
        
        matches.push({
          pattern,
          file: filePath,
          line: lineNumber,
          context: context.trim(),
          suggestedImprovements: [
            'Consider adding more specific specifiers',
            'Add proper documentation comments'
          ]
        });
      }
      pattern.regex.lastIndex = 0; // Reset regex
    }
    
    return matches;
  }

  async analyzeSubsystem(subsystem: string): Promise<SubsystemInfo> {
    const subsystemData: { [key: string]: SubsystemInfo } = {
      'Rendering': {
        name: 'Rendering',
        description: 'Unreal Engine rendering subsystem',
        coreClasses: ['URenderer', 'FSceneView', 'FRenderTarget'],
        keyFeatures: ['Deferred rendering', 'Material system', 'Lighting'],
        commonUseCases: ['Custom shaders', 'Post-processing', 'Lighting setup']
      },
      'Physics': {
        name: 'Physics',
        description: 'Physics simulation subsystem',
        coreClasses: ['UPhysicsEngine', 'FPhysScene', 'UBodySetup'],
        keyFeatures: ['PhysX integration', 'Collision detection', 'Physical materials'],
        commonUseCases: ['Character movement', 'Vehicle simulation', 'Destructible environments']
      }
    };

    if (!subsystemData[subsystem]) {
      throw new Error(`Unknown subsystem: ${subsystem}`);
    }

    return subsystemData[subsystem];
  }

  async queryApiReference(query: string, options: {
    category?: string;
    module?: string;
    includeExamples?: boolean;
    maxResults?: number;
  } = {}): Promise<ApiQueryResult[]> {
    // Mock API data for demonstration
    const mockApiData: ApiReference[] = [
      {
        className: 'AActor',
        description: 'Base class for all actors in the game',
        module: 'Core',
        category: 'Actor',
        syntax: 'class AActor : public UObject',
        examples: ['AActor* MyActor = GetWorld()->SpawnActor<AActor>();'],
        remarks: ['Actors are the base building blocks of the game']
      }
    ];

    const results = mockApiData
      .filter(api => api.className.toLowerCase().includes(query.toLowerCase()))
      .slice(0, options.maxResults || 10)
      .map(api => ({
        reference: api,
        learningResources: [
          {
            title: `${api.className} Documentation`,
            url: `https://dev.epicgames.com/documentation/en-us/unreal-engine/API/Core/${api.className}`,
            type: 'documentation' as const
          }
        ],
        relevance: 100
      }));

    return results;
  }
}