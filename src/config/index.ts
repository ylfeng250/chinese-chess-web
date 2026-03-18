/**
 * 统一配置管理
 * 从 config.yaml 或环境变量加载配置
 */

import { readFileSync, existsSync } from "fs";
import { join } from "path";

interface Config {
  server: {
    url: string;
    port: number;
  };
  openai: {
    apiKey: string;
    baseUrl: string;
    model: string;
  };
  serverBot: {
    enabled: boolean;
    name: string;
  };
}

let cachedConfig: Config | null = null;

/**
 * 加载配置
 */
export function loadConfig(): Config {
  if (cachedConfig) {
    return cachedConfig;
  }

  // 默认配置
  const defaultConfig: Config = {
    server: {
      url: "http://localhost:3000",
      port: 3000,
    },
    openai: {
      apiKey: "",
      baseUrl: "https://coding.dashscope.aliyuncs.com/v1",
      model: "kimi-k2.5",
    },
    serverBot: {
      enabled: true,
      name: "Server-Bot",
    },
  };

  // 尝试从 config.yaml 加载
  const configPath = join(process.cwd(), "config.yaml");
  if (existsSync(configPath)) {
    try {
      const yamlContent = readFileSync(configPath, "utf-8");
      const yamlConfig = parseYaml(yamlContent);

      // 合并配置
      if (yamlConfig.server) {
        defaultConfig.server = { ...defaultConfig.server, ...yamlConfig.server };
      }
      if (yamlConfig.openai) {
        // 映射 snake_case 到 camelCase
        const openaiConfig = yamlConfig.openai;
        defaultConfig.openai = {
          ...defaultConfig.openai,
          ...(openaiConfig.api_key && { apiKey: openaiConfig.api_key }),
          ...(openaiConfig.base_url && { baseUrl: openaiConfig.base_url }),
          ...(openaiConfig.model && { model: openaiConfig.model }),
          ...(openaiConfig.apiKey && { apiKey: openaiConfig.apiKey }),
          ...(openaiConfig.baseUrl && { baseUrl: openaiConfig.baseUrl }),
        };
      }
      if (yamlConfig.server_bot || yamlConfig.serverBot) {
        const botConfig = yamlConfig.server_bot || yamlConfig.serverBot;
        defaultConfig.serverBot = { ...defaultConfig.serverBot, ...botConfig };
      }
    } catch (error) {
      console.warn("[Config] 加载 config.yaml 失败，使用默认配置:", error);
    }
  }

  // 环境变量覆盖
  if (process.env.SERVER_URL) {
    defaultConfig.server.url = process.env.SERVER_URL;
  }
  if (process.env.PORT) {
    defaultConfig.server.port = parseInt(process.env.PORT, 10);
  }
  if (process.env.OPENAI_API_KEY) {
    defaultConfig.openai.apiKey = process.env.OPENAI_API_KEY;
  }
  if (process.env.OPENAI_BASE_URL) {
    defaultConfig.openai.baseUrl = process.env.OPENAI_BASE_URL;
  }
  if (process.env.OPENAI_MODEL) {
    defaultConfig.openai.model = process.env.OPENAI_MODEL;
  }
  if (process.env.ENABLE_SERVER_BOT !== undefined) {
    defaultConfig.serverBot.enabled = process.env.ENABLE_SERVER_BOT !== "false";
  }
  if (process.env.SERVER_BOT_NAME) {
    defaultConfig.serverBot.name = process.env.SERVER_BOT_NAME;
  }

  cachedConfig = defaultConfig;
  return defaultConfig;
}

/**
 * 简单的 YAML 解析器（支持基本格式）
 */
function parseYaml(content: string): Record<string, any> {
  const result: Record<string, any> = {};
  const lines = content.split("\n");
  let currentKey = "";
  let currentObj: Record<string, any> = result;

  for (const line of lines) {
    // 跳过空行和注释
    if (!line.trim() || line.trim().startsWith("#")) {
      continue;
    }

    // 顶级键
    if (!line.startsWith(" ") && line.includes(":")) {
      const colonIndex = line.indexOf(":");
      const key = line.substring(0, colonIndex).trim();
      const value = line.substring(colonIndex + 1).trim();
      if (value === undefined || value === "") {
        // 嵌套对象
        currentKey = key;
        result[key] = {};
        currentObj = result[key] as Record<string, any>;
      } else {
        // 带引号的字符串
        if (value.startsWith('"') && value.endsWith('"')) {
          result[key] = value.slice(1, -1);
        } else if (value.startsWith("'") && value.endsWith("'")) {
          result[key] = value.slice(1, -1);
        } else if (value === "true") {
          result[key] = true;
        } else if (value === "false") {
          result[key] = false;
        } else if (!isNaN(Number(value))) {
          result[key] = Number(value);
        } else {
          result[key] = value;
        }
      }
    }
    // 嵌套键
    else if (line.startsWith("  ") && line.includes(":")) {
      const colonIndex = line.indexOf(":");
      const key = line.substring(0, colonIndex).trim();
      const value = line.substring(colonIndex + 1).trim();
      if (value.startsWith('"') && value.endsWith('"')) {
        currentObj[key] = value.slice(1, -1);
      } else if (value.startsWith("'") && value.endsWith("'")) {
        currentObj[key] = value.slice(1, -1);
      } else if (value === "true") {
        currentObj[key] = true;
      } else if (value === "false") {
        currentObj[key] = false;
      } else if (!isNaN(Number(value))) {
        currentObj[key] = Number(value);
      } else {
        currentObj[key] = value;
      }
    }
  }

  return result;
}

/**
 * 获取 OpenAI 配置（用于 Agent）
 */
export function getOpenAIConfig() {
  const config = loadConfig();
  return {
    apiKey: config.openai.apiKey,
    baseURL: config.openai.baseUrl,
    model: config.openai.model,
  };
}

/**
 * 获取服务器配置
 */
export function getServerConfig() {
  const config = loadConfig();
  return config.server;
}

/**
 * 获取 Server Bot 配置
 */
export function getServerBotConfig() {
  const config = loadConfig();
  return config.serverBot;
}