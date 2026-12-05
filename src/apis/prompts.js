import request from "@/apis/http";

/**
 * 请求优化创作提示词。
 * @param {Object} data 包含创作类型与原提示词。
 * @param {Object} opt 取消信号等请求选项。
 * @returns {Promise<Object>} 候选提示词。
 */
export const optimizePrompt = (data = {}, opt = {}) => {
  return request({
    ...opt,
    url: "/prompts/optimize",
    method: "POST",
    data,
    timeout: 60000,
  });
};

/**
 * 为文字生图请求一次创作细节补问。
 * @param {Object} data 当前提示词、画风和画幅。
 * @param {Object} options 请求取消等配置。
 * @returns {Promise<Object>} 问题与两个候选答案。
 */
export const getImageAssistantQuestion = (data, options = {}) => {
  return request({
    ...options,
    url: "/prompts/image-assistant",
    method: "POST",
    data,
    timeout: 60000,
  });
};
