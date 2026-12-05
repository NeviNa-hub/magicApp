<template>
  <creation-page title="文字生图" :steps="steps">
    <view class="flow-body">
      <app-config-card index="壹" title="画面主旨">
        <template #extra>
          <text class="prompt-count">
            {{ promptCharacterCount }} / {{ promptLimit }} 字
          </text>
        </template>
        <textarea
          v-model="prompt"
          :maxlength="promptLimit * 2"
          @input="
            prompt = normalizePromptInput($event.detail.value, promptLimit)
          "
          class="prompt-input"
          placeholder="写下你想描绘的意象"
        />
        <view class="prompt-tools">
          <button
            :disabled="isOptimizing || isSubmitting"
            @click="promptOptimizer?.optimize()"
          >
            <!-- #ifdef H5 -->
            <el-icon class="tool-icon"><MagicStick /></el-icon>
            <!-- #endif -->
            {{ isOptimizing ? "优化中…" : "AI 优化" }}
          </button>
          <button @click="randomPrompt">
            <!-- #ifdef H5 -->
            <el-icon class="tool-icon"><RefreshLeft /></el-icon>
            <!-- #endif -->
            随机意象
          </button>
          <button @click="prompt = ''">清空</button>
          <view class="prompt-cost">
            <text v-if="costQuote">预计 {{ generationCost }} 积分</text>
            <button v-else-if="quoteStatus === 'error'" @click="refreshQuote">
              费用获取失败 · 重试
            </button>
            <text v-else>
              {{ quoteStatus === "loading" ? "费用计算中…" : "费用待估算" }}
            </text>
          </view>
        </view>
        <text class="fixed-tip">
          AI 优化会将提示词发送至硅基流动，不消耗项目积分。
        </text>
      </app-config-card>

      <app-config-card index="贰" title="灵感引线">
        <view class="suggestions">
          <button
            v-for="item in suggestions"
            :key="item"
            @click="appendPrompt(item)"
          >
            ＋ {{ item }}
          </button>
        </view>
      </app-config-card>

      <app-config-card index="叁" title="画境示意">
        <view class="tuning-grid">
          <view class="tuning-row">
            <text class="tuning-label">意境基调</text>
            <text class="tuning-value">清润淡雅　墨韵沉静</text>
          </view>
          <view class="tuning-row">
            <text class="tuning-label">留白比例</text>
            <text class="tuning-value">迂阔（60%）　虚实均亭</text>
          </view>
        </view>
      </app-config-card>
    </view>

    <template #footer>
      <app-flow-button
        variant="secondary"
        :loading="isSavingDraft"
        @click="saveDraft"
      >
        保存草稿
      </app-flow-button>
      <app-flow-button
        variant="secondary"
        class="previous-button"
        @click="goBack"
      >
        上一步
      </app-flow-button>
      <app-flow-button
        block
        class="next-step-button"
        :loading="isSubmitting || isAssistantLoading"
        :disabled="!costQuote || isOptimizing || isAssistantLoading"
        @click="handleSubmit"
      >
        {{ nextStepText }}
      </app-flow-button>
    </template>

    <template #overlay>
      <prompt-optimizer
        ref="promptOptimizer"
        v-model="prompt"
        task-type="image"
        :limit="promptLimit"
        @loading="isOptimizing = $event"
      />
      <app-bottom-sheet
        v-if="assistantQuestion"
        class="image-assistant-dialog"
        title="创作助手"
        placement="center"
        show-close
        @close="assistantQuestion = null"
      >
        <text class="assistant-question">{{ assistantQuestion.question }}</text>
        <view class="assistant-options">
          <button
            v-for="(option, index) in assistantQuestion.options"
            :key="option"
            :class="{ 'is-selected': selectedAssistantOption === option }"
            @tap="selectedAssistantOption = option"
          >
            {{ index + 1 }}. {{ option }}
          </button>
        </view>
        <view
          class="assistant-custom"
          :class="{ 'is-selected': selectedAssistantOption === '__custom__' }"
        >
          <button
            class="assistant-custom-title"
            @tap="selectedAssistantOption = '__custom__'"
          >
            3. 其他
          </button>
          <input
            v-model="customChoice"
            @focus="selectedAssistantOption = '__custom__'"
            maxlength="60"
            placeholder="自行输入补充的细节"
          />
        </view>
        <template #footer>
          <app-flow-button
            block
            :disabled="!assistantAnswer.trim()"
            @click="applyAssistantChoice(assistantAnswer)"
          >
            确认并继续
          </app-flow-button>
        </template>
      </app-bottom-sheet>
      <confirm-generation-dialog
        v-if="confirmVisible"
        class="image-assistant-confirm"
        title="确认研墨成画"
        :cost="generationCost"
        :tokens="generationTokens"
        :estimated-time="estimatedTime || '待定'"
        note="确认后按提示词实时计价扣除积分，模型未产出结果时自动退回本次积分；结果链接约 1 小时后失效，请及时保存。"
        confirm-text="确认研墨成画"
        :loading="isSubmitting"
        :confirm-disabled="!costQuote"
        @cancel="confirmVisible = false"
        @confirm="confirmGenerate"
      >
        <view v-if="assistantChoice" class="assistant-summary">
          <view class="assistant-summary-meta">
            <text>{{ selectedStyle }}</text>
            <text>{{ draft.ratio || "1:1" }}</text>
          </view>
          <view class="assistant-summary-section">
            <text class="assistant-summary-label">
            {{assistantChoice.question}}
            </text>
            <text class="assistant-summary-answer">
            {{assistantChoice.answer}}
            </text>
          </view>
          <view class="assistant-summary-section">
            <text class="assistant-summary-label">最终提示词</text>
            <text class="assistant-summary-prompt">{{ prompt }}</text>
          </view>
          <view class="assistant-summary-actions">
            <button @tap="reopenAssistant">修改选择</button>
            <button v-if="!costQuote" @tap="refreshQuote">重新获取费用</button>
          </view>
        </view>
      </confirm-generation-dialog>
      <generation-dialog
        v-if="progressVisible"
        title="研墨成画"
        type="creation"
        :status="taskStatus"
        :progress="taskProgress"
        :progress-label="taskStage"
        :note="taskNote"
        :result-url="taskResultUrl"
        :canceling="isCanceling"
        :retrying="isRetrying"
        :status-unavailable="statusUnavailable"
        :refreshing="isRefreshingStatus"
        @cancel="cancelTask"
        @retry="retryTask"
        @refresh="refreshTaskStatus"
        @back="uni.redirectTo({ url: '/pages/workbench/index' })"
        @library="uni.navigateTo({ url: '/pages/library/index' })"
      />
    </template>
  </creation-page>
</template>

<script setup>
import { computed, onUnmounted, ref } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";

// #ifdef H5
import { MagicStick, RefreshLeft } from "@element-plus/icons-vue";
// #endif

import { TASK_STATUS } from "@/apis/constants";
import { getImageTaskStatus } from "@/apis/text-to-image";
import {
  getEditingDraft,
  clearEditingDraft,
  persistEditingDraft,
} from "@/utils/creation-draft";
import { getImageAssistantQuestion } from "@/apis/prompts";
import AppBottomSheet from "@/components/AppBottomSheet/index.vue";
import { submitImageGeneration } from "@/utils/image-generation";
import AppConfigCard from "@/components/AppConfigCard/index.vue";
import AppFlowButton from "@/components/AppFlowButton/index.vue";
import ConfirmGenerationDialog from "@/components/ConfirmGenerationDialog/index.vue";
import CreationPage from "@/components/CreationPage/index.vue";
import PromptOptimizer from "@/components/PromptOptimizer/index.vue";
import GenerationDialog from "@/components/GenerationDialog/index.vue";
import useCreationQuote from "@/hooks/useCreationQuote";
import useTaskActions from "@/hooks/useTaskActions";
import useTaskPolling from "@/hooks/useTaskPolling";
import { loadPointsBalance } from "@/stores";
import {
  DRAFT_KEYS,
  readCreationDraft,
  saveCreationDraft,
} from "@/utils/creation-draft";
import {
  appendPromptText,
  countPromptCharacters,
  limitPromptCharacters,
  normalizePromptInput,
} from "@/utils/prompt";
import { getErrorMessage, isApiError } from "@/utils/request";
import {
  buildFailureNote,
  getTaskRefundPoints,
  getTaskRetryCost,
} from "@/utils/task-refund";

const steps = [
  {
    label: "落墨构想",
    state: "done",
  },
  {
    label: "甄选画风",
    state: "active",
  },
];
const selectedStyle = ref("");
const prompt = ref("");
const isSavingDraft = ref(false);
const isOptimizing = ref(false);
const promptOptimizer = ref(null);
const promptLimit = 400;
const promptCharacterCount = computed(() =>
  countPromptCharacters(prompt.value),
);
const suggestions = [
  "江南烟雨",
  "宋代山水",
  "青绿设色",
  "晨曦微光",
  "枯墨留白",
];
const randomPromptText =
  "薄雾晨光里的青绿山水，远处层峦叠嶂，近处一叶轻舟掠过溪面";
const estimatedTime = "约 6~8 秒";
const TASK_STAGE_TEXT = {
  [TASK_STATUS.PENDING]: "排队等待",
  [TASK_STATUS.PROCESSING]: "气韵流转",
  [TASK_STATUS.COMPLETED]: "生成完成",
  [TASK_STATUS.FAILED]: "生成失败",
  [TASK_STATUS.CANCELED]: "已取消创作",
};
const TASK_NOTE_TEXT = {
  [TASK_STATUS.PENDING]:
    "任务已创建，正在排队等待云端处理，离开页面不影响生成。",
  [TASK_STATUS.PROCESSING]: "云端研墨中，离开页面或切换画风不影响生成。",
  [TASK_STATUS.COMPLETED]: "画卷已完成，可轻触画卷放大查看或前往作品库。",
  [TASK_STATUS.CANCELED]: "创作已取消。",
};
const draft = ref(readCreationDraft(DRAFT_KEYS.image) || {});
const isAssistantLoading = ref(false);
const assistantQuestion = ref(null);
const assistantChoice = ref(null);
const customChoice = ref("");
const selectedAssistantOption = ref("");
const assistantAnswer = computed(() =>
  selectedAssistantOption.value === "__custom__"
    ? customChoice.value
    : selectedAssistantOption.value,
);
const nextStepText = computed(() =>
  isSubmitting.value
    ? "创建中…"
    : isAssistantLoading.value
      ? "构思中…"
      : "下一步：完善创作 →",
);
let assistantController = null;
let assistantBasePrompt = "";
let lastAssistantQuestion = null;

// 页面隐藏或卸载后忽略旧请求，避免返回时弹出过期的问题。
const cancelAssistantRequest = () => {
  assistantController?.abort();
};

onHide(cancelAssistantRequest);
onUnmounted(cancelAssistantRequest);

// 返回本次补问，修改选择时始终从原提示词重新组合。
const reopenAssistant = () => {
  confirmVisible.value = false;
  assistantQuestion.value = lastAssistantQuestion;
};

/**
 * 将用户选择补充到原提示词，触发重新报价后进入生成确认。
 * @param {string} answer 用户选中的创作细节。
 * @returns {void}
 */
const applyAssistantChoice = (answer) => {
  const value = answer.trim();
  const combined = assistantBasePrompt + "，" + value;
  if (!value || countPromptCharacters(combined) > promptLimit) {
    uni.showToast({
      title: "补充后超过400字，请精简提示词或补充内容",
      icon: "none",
    });
    return;
  }
  assistantChoice.value = {
    question: assistantQuestion.value.question,
    answer: value,
  };
  prompt.value = combined;
  refreshQuote();
  assistantQuestion.value = null;
  confirmVisible.value = true;
};

const confirmVisible = ref(false);
const progressVisible = ref(false);
const isSubmitting = ref(false);
const taskId = ref("");
const taskProgress = ref(0);
const taskStatus = ref(TASK_STATUS.PENDING);
const taskMessage = ref("");
const statusUnavailable = ref(false);
const isRefreshingStatus = ref(false);
const taskResultUrl = ref("");
const taskRetryCost = ref(0);

const {
  quote: costQuote,
  quoteStatus,
  refreshQuote,
} = useCreationQuote({
  getParams: () => {
    prompt.value = normalizePromptInput(prompt.value, promptLimit);
    return {
      task_type: "image",
      prompt: prompt.value.trim(),
      style: selectedStyle.value,
    };
  },
});

const generationCost = computed(() => costQuote.value?.cost_points ?? "—");
const generationTokens = computed(() => costQuote.value?.total_tokens || 0);

const taskStage = computed(
  () => TASK_STAGE_TEXT[taskStatus.value] || "任务已创建",
);

const taskNote = computed(() => {
  if (taskStatus.value === TASK_STATUS.CANCELED && taskMessage.value) {
    return taskMessage.value;
  }
  if (taskStatus.value === TASK_STATUS.FAILED) {
    return taskMessage.value || "生成失败，请返回重新尝试。";
  }

  return (
    TASK_NOTE_TEXT[taskStatus.value] || TASK_NOTE_TEXT[TASK_STATUS.PENDING]
  );
});

const { start: startPolling, stop: stopPolling } = useTaskPolling({
  fetchTask: () => getImageTaskStatus({ taskId: taskId.value }),
  interval: 3000,
  maxAttempts: 60,
  isCompleted: (data) => data.status === TASK_STATUS.COMPLETED,
  isFailed: (data) => data.status === TASK_STATUS.FAILED,
  isCanceled: (data) => data.status === TASK_STATUS.CANCELED,
  onProgress: (data) => {
    statusUnavailable.value = false;
    isRefreshingStatus.value = false;
    taskStatus.value = data.status || TASK_STATUS.PROCESSING;
    taskProgress.value = Number(data.progress) || 0;

    if (data.result_urls?.[0]) {
      taskResultUrl.value = data.result_urls[0];
    }
  },
  onCompleted: (data) => {
    isRefreshingStatus.value = false;
    taskStatus.value = TASK_STATUS.COMPLETED;
    taskProgress.value = 100;
    taskResultUrl.value = data.result_urls?.[0] || "";
  },
  onFailed: (error, data) => {
    isRefreshingStatus.value = false;
    taskStatus.value = TASK_STATUS.FAILED;
    taskRetryCost.value = getTaskRetryCost(data);
    taskMessage.value = buildFailureNote(
      data,
      getErrorMessage(error, "生成失败，请稍后重试。"),
    );
    uni.showToast({
      title: taskMessage.value,
      icon: "none",
    });
  },
  onUnavailable: () => {
    isRefreshingStatus.value = false;
    statusUnavailable.value = true;
    taskMessage.value = "暂时无法获取任务状态，任务仍可能在处理中。";
  },
  onCanceled: (data) => applyCanceledState(data),
});

/**
 * 展示任务取消结果及本次实际退回的积分。
 * @param {Object} data 任务状态。
 * @returns {void}
 */
const applyCanceledState = (data) => {
  stopPolling();
  isRefreshingStatus.value = false;
  statusUnavailable.value = false;
  taskStatus.value = TASK_STATUS.CANCELED;
  taskResultUrl.value = "";
  const refunded = getTaskRefundPoints(data);
  taskMessage.value =
    refunded > 0 ? `创作已取消，本次退回 ${refunded} 积分。` : "创作已取消。";
};

// 状态查询恢复后继续查询原任务，不重新创建或扣费
const refreshTaskStatus = () => {
  if (isRefreshingStatus.value) return;
  isRefreshingStatus.value = true;
  statusUnavailable.value = false;
  startPolling();
};

// 用随机意象覆盖当前主旨
const randomPrompt = () => {
  prompt.value = limitPromptCharacters(randomPromptText, promptLimit);
};

/**
 * 将灵感词追加到画面主旨，已有内容时用逗号衔接。
 * @param {string} value 待追加的灵感词。
 * @returns {void}
 */
const appendPrompt = (value) => {
  prompt.value = limitPromptCharacters(
    appendPromptText(prompt.value, value),
    promptLimit,
  );
};

// 返回创作第一步，并保留本步尚未提交的编辑内容。
const goBack = () => {
  saveCreationDraft(DRAFT_KEYS.image, {
    ...draft.value,
    style: selectedStyle.value,
    prompt: prompt.value,
  });
  const pages = getCurrentPages();
  if (pages[pages.length - 2]?.route === "pages/image-creation/index") {
    uni.navigateBack();
    return;
  }

  uni.redirectTo({ url: "/pages/image-creation/index?resume=1" });
};

// 校验构思内容后弹出生成确认
const handleSubmit = async () => {
  prompt.value = normalizePromptInput(prompt.value, promptLimit);
  if (
    isSubmitting.value ||
    isSavingDraft.value ||
    isOptimizing.value ||
    isAssistantLoading.value ||
    !costQuote.value
  ) {
    return;
  }

  if (!selectedStyle.value) {
    uni.showToast({ title: "请先选择一种画风", icon: "none" });
    return;
  }

  if (!prompt.value.trim()) {
    uni.showToast({ title: "请先填写画面主旨意象", icon: "none" });
    return;
  }

  if (
    assistantChoice.value &&
    prompt.value === assistantBasePrompt + "，" + assistantChoice.value.answer
  ) {
    confirmVisible.value = true;
    return;
  }
  assistantChoice.value = null;
  isAssistantLoading.value = true;
  assistantController = new AbortController();
  assistantBasePrompt = prompt.value.trim();
  const style = selectedStyle.value;
  const ratio = draft.value.ratio || "1:1";
  try {
    const result = await getImageAssistantQuestion(
      { prompt: assistantBasePrompt, style, ratio },
      { signal: assistantController.signal },
    );
    if (assistantController.signal.aborted) return;
    if (
      prompt.value.trim() !== assistantBasePrompt ||
      selectedStyle.value !== style ||
      (draft.value.ratio || "1:1") !== ratio
    ) {
      uni.showToast({
        title: "创作内容已修改，请重新进入下一步",
        icon: "none",
      });
      return;
    }
    if (
      typeof result?.question !== "string" ||
      !result.question.trim() ||
      !Array.isArray(result.options) ||
      result.options.length !== 2 ||
      result.options.some((item) => typeof item !== "string" || !item.trim()) ||
      result.options[0] === result.options[1]
    ) {
      throw new Error("助手返回内容无效，请重试");
    }
    lastAssistantQuestion = result;
    assistantQuestion.value = result;
    customChoice.value = "";
    selectedAssistantOption.value = "";
  } catch (error) {
    if (!isApiError(error) && !assistantController.signal.aborted)
      uni.showToast({ title: "创作助手暂不可用，请重试", icon: "none" });
  } finally {
    isAssistantLoading.value = false;
  }
};

// 启动任务轮询并重置当前任务状态
const startTaskPolling = () => {
  taskProgress.value = 0;
  taskStatus.value = TASK_STATUS.PENDING;
  statusUnavailable.value = false;
  taskMessage.value = "";
  taskResultUrl.value = "";
  taskRetryCost.value = 0;
  startPolling();
};

const { cancelTask, retryTask, isCanceling, isRetrying } = useTaskActions({
  getTaskId: () => taskId.value,
  getRetryCost: () => taskRetryCost.value,
  onCanceled: (data) => applyCanceledState(data),
  onRetried: () => startTaskPolling(),
});

// 保存当前文字生图参数。
const saveDraft = async () => {
  prompt.value = normalizePromptInput(prompt.value, promptLimit);
  if (
    isSavingDraft.value ||
    isSubmitting.value ||
    confirmVisible.value ||
    !prompt.value.trim()
  ) {
    if (!prompt.value.trim())
      uni.showToast({ title: "请填写提示词", icon: "none" });
    return;
  }
  isSavingDraft.value = true;
  try {
    await persistEditingDraft("image", {
      prompt: prompt.value.trim(),
      style: selectedStyle.value,
      ratio: draft.value.ratio,
    });
    uni.showToast({ title: "草稿已保存", icon: "none" });
  } catch {
    uni.showToast({ title: "保存失败", icon: "none" });
  } finally {
    isSavingDraft.value = false;
  }
};

/**
 * 确认生成后创建文字生图任务。
 * @returns {Promise<void>}
 */
const confirmGenerate = async () => {
  prompt.value = normalizePromptInput(prompt.value, promptLimit);
  if (
    isSubmitting.value ||
    isSavingDraft.value ||
    isOptimizing.value ||
    isAssistantLoading.value ||
    !costQuote.value
  ) {
    return;
  }

  const requestData = {
    prompt: prompt.value.trim(),
    style: selectedStyle.value,
    ratio: draft.value.ratio || "1:1",
  };

  isSubmitting.value = true;

  try {
    const task = await submitImageGeneration({
      prompt: requestData.prompt,
      style: requestData.style,
      ratio: requestData.ratio,
      ...(getEditingDraft()?.task_type === "image"
        ? { draft_id: getEditingDraft().id }
        : {}),
    });

    if (!task?.task_id) {
      uni.showToast({ title: "任务创建失败，请重试", icon: "none" });
      return;
    }

    clearEditingDraft();
    confirmVisible.value = false;
    draft.value = { ...draft.value, ...requestData };
    saveCreationDraft(DRAFT_KEYS.image, draft.value);
    // 创建任务已扣减积分，刷新共享缓存供页头展示。
    loadPointsBalance({ force: true });
    taskId.value = task.task_id;
    progressVisible.value = true;
    startTaskPolling();
    taskStatus.value = task.status || TASK_STATUS.PENDING;
  } catch (error) {
    if (!isApiError(error)) {
      uni.showToast({
        title: getErrorMessage(error, "创建任务失败，请稍后重试"),
        icon: "none",
      });
    }
  } finally {
    isSubmitting.value = false;
  }
};

onShow(() => {
  const currentDraft = readCreationDraft(DRAFT_KEYS.image);

  if (!currentDraft?.style) {
    uni.showToast({ title: "请先完成构思意境", icon: "none" });
    uni.redirectTo({ url: "/pages/image-creation/index" });
    return;
  }

  draft.value = currentDraft;
  selectedStyle.value = currentDraft.style;
  prompt.value = limitPromptCharacters(currentDraft.prompt || "", promptLimit);
});
</script>

<style scoped lang="scss">
.assistant-question {
  display: block;
  margin: 24rpx 0;
  color: $color-ink;
}

.assistant-options,
.assistant-custom,
.assistant-summary {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  color: #28483f;
  font-size: 24rpx;
  line-height: 1.6;

  button {
    width: 100%;
    box-sizing: border-box;
    margin: 0;
    padding: 16rpx 20rpx;
    border: 1rpx solid #dce6e0;
    border-radius: 14rpx;
    background: #f6f9f7;
    color: #28483f;
    font-size: 24rpx;
    line-height: 1.5;
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;

    &.is-selected,
    &:active {
      border-color: #6b9281;
      background: #e9f0ec;
    }

    &::after {
      border: 0;
    }
  }
}

.assistant-custom {
  margin-top: 16rpx;
  padding: 16rpx 20rpx;
  border: 1rpx solid #dce6e0;
  border-radius: 14rpx;
  background: #f6f9f7;

  &.is-selected {
    border-color: #6b9281;
    background: #e9f0ec;
  }

  .assistant-custom-title {
    align-self: stretch;
    width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: #28483f;
    text-align: left;
  }

  input {
    width: 100%;
    height: 72rpx;
    box-sizing: border-box;
    padding: 12rpx 16rpx;
    border: 1rpx solid #dce6e0;
    border-radius: 10rpx;
    background: #fff;
    color: #28483f;
    font-size: 24rpx;
  }

  button {
    align-self: flex-end;
    width: auto;
    padding: 10rpx 20rpx;
    border-color: #375b4f;
    background: #375b4f;
    color: #fff;
    text-align: center;

    &[disabled] {
      border-color: #dce6e0;
      background: #e7eeea;
      color: #879a90;
    }
  }
}

.assistant-summary {
  margin-top: 24rpx;
  padding: 24rpx;
  border: 1rpx solid #e2eae5;
  border-radius: 18rpx;
  background: #f8faf7;
  overflow-wrap: anywhere;
}

.assistant-summary-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;

  text {
    padding: 4rpx 14rpx;
    border-radius: 8rpx;
    background: #eaf0ec;
    color: #526d60;
    font-size: 22rpx;
  }
}

.assistant-summary-section {
  display: flex;
  flex-direction: column;
  gap: 8rpx;

  & + & {
    padding-top: 16rpx;
    border-top: 1rpx solid #e2eae5;
  }
}

.assistant-summary-label {
  color: #788b80;
  font-size: 22rpx;
  line-height: 1.5;
}

.assistant-summary-answer {
  color: #28483f;
  font-size: 26rpx;
  font-weight: 600;
}

.assistant-summary-prompt {
  color: #28483f;
  font-size: 24rpx;
  line-height: 1.7;
  white-space: pre-wrap;
}

.assistant-summary-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 12rpx;

  button {
    width: auto;
    padding: 6rpx 16rpx;
    background: transparent;
    color: #526d60;
    font-size: 22rpx;
    line-height: 1.5;
  }
}

@media (min-width: $breakpoint-desktop) {
  .image-assistant-confirm {
    align-items: center;

    :deep(.sheet.is-bottom) {
      border-radius: 20px;
    }
  }

  .assistant-question {
    margin: 16px 0;
    font-size: 16px;
  }

  .assistant-options,
  .assistant-custom,
  .assistant-summary {
    gap: 12px;
    font-size: 14px;

    button {
      padding: 10px 16px;
      font-size: 14px;
    }
  }

  .assistant-summary {
    padding: 18px;

    .assistant-summary-label,
    .assistant-summary-meta text {
      font-size: 12px;
    }

    .assistant-summary-answer,
    .assistant-summary-prompt {
      font-size: 14px;
    }

    .assistant-summary-actions button {
      padding: 4px 10px;
      font-size: 12px;
    }
  }
}

.fixed-tip {
  display: block;
  margin-top: 12rpx;
  color: #6f8179;
  font-size: 24rpx;
}
.flow-body {
  @include flow-body(3);
}

.prompt-count {
  flex-shrink: 0;
  color: $color-muted;
  font-size: 24rpx;
  font-weight: 400;
}

.prompt-input {
  width: 100%;
  height: 250rpx;
  font-size: 28rpx;
  line-height: 1.6;
  box-sizing: border-box;
}

.prompt-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12rpx;
  margin-top: 16rpx;
}

.prompt-tools button,
.suggestions button {
  @include tap-area(56rpx);
  gap: 8rpx;
  margin: 0;
  padding: 0 12rpx;
  border: 1rpx solid $color-line;
  border-radius: 12rpx;
  background: $color-surface;
  color: $color-primary-deep;
  font-size: 22rpx;
  line-height: 1;
}

.prompt-tools button:after,
.suggestions button:after {
  border: 0;
}

.tool-icon {
  font-size: 26rpx;
}

.prompt-cost {
  margin-left: auto;
  color: $color-primary-deep;
  font-size: 22rpx;
  white-space: nowrap;

  button {
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 0;
    background: transparent;
    font-size: inherit;
    line-height: 1.5;
  }
}

.suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.suggestions button {
  color: #4e665e;
}

.tuning-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 16rpx 0;
  border-top: 1rpx solid $color-line;
}

.tuning-label {
  flex-shrink: 0;
  color: $color-ink;
  font-size: 28rpx;
  font-weight: 700;
}

.tuning-value {
  color: $color-muted;
  font-size: 24rpx;
}

.previous-button {
  width: 150rpx;
  flex-shrink: 0;
}

.next-step-button {
  white-space: nowrap;
}

@media (min-width: $breakpoint-desktop) {
  .tuning-row {
    border-top: 0;
    flex-wrap: wrap;
  }
}
</style>
