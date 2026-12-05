import { onUnmounted, ref, watch } from "vue";

import { getCreationQuote } from "@/apis/pricing";

const DEFAULT_DEBOUNCE = 2000; // 停止输入 3 秒后请求报价。

/**
 * 按提示词实时获取创作报价；输入变化后防抖请求，旧响应不会覆盖新结果。
 * @param {Object} options 报价参数。
 * @param {() => Object} options.getParams 返回 task_type、prompt、style 的取值方法。
 * @param {number} [options.delay] 防抖时长，默认 2000 毫秒。
 * @returns {{ quote: import("vue").Ref<Object|null>, refreshQuote: Function }} 报价结果和刷新方法。
 */
const useCreationQuote = ({ getParams, delay = DEFAULT_DEBOUNCE }) => {
  const quote = ref(null);
  const quoteStatus = ref("waiting");

  let timer = null;
  let controller = null;
  let requestSequence = 0;
  let pendingKey = null;
  let isDisposed = false;

  /**
   * 请求参数快照对应的报价，仅接受最新请求的结果。
   * @param {number} sequence 请求代次。
   * @param {Object} params 本次报价参数快照。
   * @returns {Promise<void>} 请求处理完成。
   */
  const fetchQuote = async (sequence, params) => {
    timer = null;
    controller = new AbortController();
    quoteStatus.value = "loading";
    try {
      const data = await getCreationQuote(params, {
        signal: controller.signal,
      });
      if (!isDisposed && sequence === requestSequence) {
        quote.value = data;
        quoteStatus.value = "ready";
      }
    } catch {
      if (!isDisposed && sequence === requestSequence)
        quoteStatus.value = "error";
      // 报价失败时保留空状态，页面可手动重试。
    } finally {
      if (sequence === requestSequence) {
        controller = null;
        pendingKey = null;
      }
    }
  };

  // 合并连续输入和重复点击，参数变化时取消旧请求并清空旧报价。
  const scheduleQuote = () => {
    if (isDisposed) return;
    const key = JSON.stringify(getParams());
    if (key === pendingKey) return;
    clearTimeout(timer);
    requestSequence += 1;
    controller?.abort();
    controller = null;
    pendingKey = key;
    quote.value = null;
    quoteStatus.value = "waiting";
    const sequence = requestSequence;
    const params = JSON.parse(key);
    timer = setTimeout(() => fetchQuote(sequence, params), delay);
  };

  watch(() => JSON.stringify(getParams()), scheduleQuote, { immediate: true });

  onUnmounted(() => {
    isDisposed = true;
    clearTimeout(timer);
    requestSequence += 1;
    controller?.abort();
    pendingKey = null;
  });

  return { quote, quoteStatus, refreshQuote: scheduleQuote };
};

export default useCreationQuote;
