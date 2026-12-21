<style scoped>
/* =============================================
   系统配置：状态条 → 分栏 → 单页表单
   沿用「玻璃 + 朱印」令牌，颜色全部走 design-tokens
   ============================================= */

.panel-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--gap-4);
  padding-bottom: 10px;
  border-bottom: 1px solid var(--rule-2);
  margin-bottom: var(--gap-4);
}

.panel-head h2 {
  font-size: var(--text-md);
  letter-spacing: 0.06em;
  margin: 0;
}

.panel-head span {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  letter-spacing: 0.08em;
  color: var(--ink-3);
}

.hint {
  margin: 0 0 var(--gap-4);
  font-size: var(--text-xs);
  line-height: 1.9;
  color: var(--ink-3);
}

.hint code,
.note code {
  font-family: var(--font-mono);
  font-size: 0.95em;
  color: var(--ink-2);
}

/* ---- 凭证条 ---- */
.token-bar {
  display: flex;
  gap: var(--gap-2);
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: var(--gap-4);
}

.token-bar :deep(.el-input) {
  max-width: 320px;
}

.load-error {
  margin-bottom: var(--gap-4);
}

/* ---- 运行态信息条 ---- */
.runtime-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0;
  padding: var(--gap-3) 0;
  margin-bottom: var(--gap-4);
  border-top: 1px solid var(--rule);
  border-bottom: 1px solid var(--rule);
}

.runtime-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 var(--gap-5);
  border-left: 1px solid var(--rule);
  min-width: 0;
}

.runtime-item:first-child {
  padding-left: 0;
  border-left: 0;
}

.runtime-label {
  font-size: var(--text-2xs);
  letter-spacing: 0.12em;
  color: var(--ink-3);
}

.runtime-value {
  font-size: var(--text-xs);
  color: var(--ink-2);
  white-space: nowrap;
}

.runtime-value.is-warn {
  color: var(--seal);
}

/* ---- 分栏标签 ---- */
.tabs {
  display: flex;
  gap: 2px;
  border-bottom: 1px solid var(--rule-2);
  margin-bottom: var(--gap-5);
  overflow-x: auto;
  scrollbar-width: none;
}

.tabs::-webkit-scrollbar {
  display: none;
}

.tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 13px 11px;
  margin-bottom: -1px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  color: var(--ink-2);
  cursor: pointer;
  white-space: nowrap;
  transition: color var(--dur) var(--ease), border-color var(--dur) var(--ease);
}

.tab:hover {
  color: var(--ink);
}

.tab.is-active {
  color: var(--seal);
  font-weight: 600;
  border-bottom-color: var(--seal);
}

.tab-dot {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--ink-3);
  opacity: 0.45;
}

.tab-dot.is-ok {
  background: var(--color-success);
  opacity: 1;
}

.tab-dot.is-warn {
  background: var(--seal);
  opacity: 1;
}

/* ---- 分栏标题 ---- */
.pane-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--gap-4);
  margin-bottom: var(--gap-4);
}

.pane-head h3 {
  font-size: var(--text-base);
  letter-spacing: 0.02em;
  margin: 0 0 3px;
}

.pane-head p {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.8;
  color: var(--ink-3);
  max-width: 46em;
}

.pane-head .chip {
  flex-shrink: 0;
  margin-top: 2px;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---- 表单 ---- */
.config-form {
  max-width: 720px;
}

.pane :deep(.el-form-item) {
  margin-bottom: 16px;
}

.pane :deep(.el-form-item__label) {
  font-size: var(--text-xs);
  letter-spacing: 0.03em;
  color: var(--ink-2);
  margin-bottom: 4px;
}

.field-pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--gap-4);
}

.field-pair :deep(.el-input-number) {
  width: 100%;
}

.proxy-address {
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
}

.note {
  margin: 2px 0 0;
  font-size: var(--text-xs);
  line-height: 1.85;
  color: var(--ink-3);
}

.pane-alert {
  margin: 0 0 var(--gap-4);
}

/* ---- 图片加载模式 ---- */
.mode-label {
  font-size: var(--text-xs);
  letter-spacing: 0.03em;
  color: var(--ink-2);
  margin-bottom: 6px;
}

.mode-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--gap-3);
  margin-bottom: var(--gap-4);
}

.mode-option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  text-align: left;
  border: 1px solid var(--rule-2);
  border-radius: var(--r-md);
  background: var(--paper-2);
  color: var(--ink-2);
  font-family: var(--font-sans);
  cursor: pointer;
  transition: border-color var(--dur) var(--ease), background var(--dur) var(--ease), color var(--dur) var(--ease);
}

.mode-option:hover {
  border-color: var(--ink-3);
}

.mode-option.is-active {
  border-color: var(--seal);
  background: var(--seal-wash);
  color: var(--ink);
}

.mode-radio {
  display: grid;
  place-items: center;
  width: 14px;
  height: 14px;
  margin-top: 3px;
  flex-shrink: 0;
  border: 1px solid var(--ink-3);
  border-radius: 50%;
}

.mode-option.is-active .mode-radio {
  border-color: var(--seal);
}

.mode-option.is-active .mode-radio::after {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--seal);
}

.mode-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.mode-name {
  font-size: var(--text-sm);
  font-weight: 600;
}

.mode-desc {
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--ink-3);
}

.field-group {
  transition: opacity var(--dur) var(--ease);
}

.field-group.is-disabled {
  opacity: 0.62;
}

/* ---- 开关行 ---- */
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap-4);
  padding: var(--gap-3) var(--gap-4);
  margin-bottom: var(--gap-4);
  border: 1px solid var(--rule);
  border-radius: var(--r-md);
  background: var(--paper-2);
}

.switch-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.switch-title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--ink);
}

.switch-desc {
  font-size: var(--text-xs);
  line-height: 1.75;
  color: var(--ink-3);
}

/* ---- 代理连通性测试 ---- */
.test-box {
  padding: var(--gap-4);
  margin: var(--gap-4) 0 var(--gap-5);
  border: 1px solid var(--rule);
  border-radius: var(--r-md);
  background: var(--paper-2);
}

.test-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: var(--gap-3);
}

.test-title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--ink);
}

.test-desc {
  font-size: var(--text-xs);
  line-height: 1.75;
  color: var(--ink-3);
}

.test-bar {
  display: flex;
  gap: var(--gap-2);
  align-items: center;
}

.test-bar :deep(.el-input) {
  flex: 1;
  min-width: 0;
}

.test-result {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: var(--gap-3);
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--ink-2);
}

.test-result i {
  font-size: 14px;
  flex-shrink: 0;
}

.test-result.is-ok i {
  color: var(--color-success);
}

.test-result.is-fail i {
  color: var(--color-danger);
}

.test-result-text {
  min-width: 0;
  word-break: break-word;
}

.test-result-cost {
  margin-left: auto;
  flex-shrink: 0;
  font-size: var(--text-2xs);
  color: var(--ink-3);
}

/* ---- 按用途代理 ---- */
.usage-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--gap-3);
  padding-bottom: 8px;
  border-bottom: 1px solid var(--rule-2);
  margin-bottom: 2px;
}

.usage-title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--ink);
}

.usage-hint {
  font-size: var(--text-2xs);
  color: var(--ink-3);
  letter-spacing: 0.04em;
}

.usage-list {
  display: flex;
  flex-direction: column;
}

.usage-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap-4);
  padding: var(--gap-3) 0;
  border-bottom: 1px solid var(--rule);
}

.usage-control {
  display: flex;
  align-items: center;
  gap: var(--gap-3);
  flex-shrink: 0;
}

/* ---- 底部操作 ---- */
.form-actions {
  display: flex;
  align-items: center;
  gap: var(--gap-2);
  flex-wrap: wrap;
  margin-top: var(--gap-5);
  padding-top: var(--gap-4);
  border-top: 1px solid var(--rule-2);
}

.stamp {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  letter-spacing: 0.04em;
  color: var(--ink-3);
}

@media (max-width: 640px) {
  .token-bar {
    flex-direction: column;
    align-items: stretch;
  }

  .token-bar :deep(.el-input) {
    max-width: none;
  }

  .runtime-item {
    padding: 6px var(--gap-4) 6px 0;
    border-left: 0;
    width: 50%;
  }

  .runtime-item:nth-child(odd) {
    padding-left: 0;
  }

  .field-pair,
  .proxy-address,
  .mode-options {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .mode-options {
    gap: var(--gap-3);
  }

  .switch-row,
  .usage-row {
    align-items: flex-start;
  }

  .pane-head {
    flex-wrap: wrap;
  }

  .test-bar {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>

<template>
  <div class="ink-in sys-config">
    <div class="panel-head">
      <h2>系统配置</h2>
      <span>仅管理员 · 存于数据库</span>
    </div>

    <p class="hint">
      保存后立即生效，并写入 <code>sys_config</code> 表。API Key 与代理密码默认脱敏显示，未修改时保留原值。
    </p>

    <div class="token-bar">
      <el-input v-model="adminToken" type="password" show-password clearable placeholder="可选：管理员凭证 ADMIN_TOKEN" @keyup.enter="loadConfig" />
      <el-button :loading="loading" type="primary" @click="loadConfig">读取配置</el-button>
      <el-button :loading="revealing" :disabled="!configLoaded" @click="toggleReveal">
        {{ reveal ? '隐藏完整密钥' : '查看完整密钥' }}
      </el-button>
    </div>

    <el-alert v-if="errorMessage" :title="errorMessage" type="error" show-icon :closable="false" class="load-error" />

    <div v-if="configLoaded" class="runtime-strip">
      <div class="runtime-item">
        <span class="runtime-label">存储</span>
        <span class="runtime-value mono">sys_config</span>
      </div>
      <div class="runtime-item">
        <span class="runtime-label">向量库</span>
        <span class="runtime-value mono" :class="{ 'is-warn': !runtime.vectorStoreAvailable }">
          {{ runtime.vectorStoreAvailable ? '可用' : (runtime.fullContextDeployment ? '部署级关闭' : '不可用') }}
        </span>
      </div>
      <div class="runtime-item">
        <span class="runtime-label">MCP 工具</span>
        <span class="runtime-value mono">{{ runtime.mcpToolCount }} 个</span>
      </div>
      <div class="runtime-item">
        <span class="runtime-label">上次保存</span>
        <span class="runtime-value mono">{{ formatTime(runtime.updatedAt) }}</span>
      </div>
    </div>

    <div v-if="configLoaded" class="tabs" role="tablist" aria-label="系统配置分类">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        role="tab"
        class="tab"
        :class="{ 'is-active': activeTab === tab.key }"
        :aria-selected="activeTab === tab.key"
        @click="activeTab = tab.key"
      >
        <span class="tab-dot" :class="'is-' + tabTone(tab.key)"></span>
        {{ tab.label }}
      </button>
    </div>

    <el-form
      v-if="configLoaded"
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      class="config-form"
      @submit.prevent
    >
      <div class="pane-head">
        <div>
          <h3>{{ currentTab.label }}</h3>
          <p>{{ currentTab.hint }}</p>
        </div>
        <span class="chip" :class="statusChipClass">{{ statusText }}</span>
      </div>

      <!-- 对话模型 -->
      <div v-show="activeTab === 'chat'" class="pane">
        <el-form-item label="Base URL" prop="chatBaseUrl">
          <el-input v-model="form.chatBaseUrl" placeholder="https://api.example.com/" />
        </el-form-item>
        <el-form-item label="API Key">
          <el-input v-model="form.chatApiKey" type="password" show-password placeholder="留空或保持脱敏值表示不修改" />
        </el-form-item>
        <div class="field-pair">
          <el-form-item label="模型" prop="chatModel">
            <el-input v-model="form.chatModel" placeholder="gpt-..." />
          </el-form-item>
          <el-form-item label="Temperature" prop="chatTemperature">
            <el-input-number v-model="form.chatTemperature" :min="0" :max="2" :step="0.05" :precision="2" controls-position="right" />
          </el-form-item>
        </div>
        <el-form-item label="Completions Path" prop="chatCompletionsPath">
          <el-input v-model="form.chatCompletionsPath" placeholder="/v1/chat/completions" />
        </el-form-item>
        <p class="note">该模型用于网站 AI 对话与 QQ 机器人；对话请求是否走代理在「代理」分栏设置。</p>
      </div>

      <!-- 向量检索 -->
      <div v-show="activeTab === 'vector'" class="pane">
        <div class="switch-row">
          <div class="switch-copy">
            <span class="switch-title">启用向量检索</span>
            <span class="switch-desc">开启后按相似度检索知识片段；关闭时把全部知识文档直接填入对话，无需配置向量模型。</span>
          </div>
          <el-switch v-model="vectorEnabledView" :disabled="!runtime.vectorStoreAvailable" />
        </div>

        <el-alert
          v-if="!runtime.vectorStoreAvailable"
          type="info"
          :closable="false"
          show-icon
          class="pane-alert"
          title="当前部署以全量上下文模式启动（knowledge.full-context=true），向量库未启用。如需向量检索，请先在 application 配置中将其改为 false 并重启服务。"
        />

        <div class="field-group" :class="{ 'is-disabled': embeddingDisabled }">
          <el-form-item label="向量 Base URL" prop="embeddingBaseUrl">
            <el-input v-model="form.embeddingBaseUrl" :disabled="embeddingDisabled" placeholder="https://embed.example.com/" />
          </el-form-item>
          <el-form-item label="API Key" prop="embeddingApiKey">
            <el-input v-model="form.embeddingApiKey" type="password" show-password :disabled="embeddingDisabled" placeholder="留空或保持脱敏值表示不修改" />
          </el-form-item>
          <div class="field-pair">
            <el-form-item label="模型" prop="embeddingModel">
              <el-input v-model="form.embeddingModel" :disabled="embeddingDisabled" placeholder="text-embedding-3-small" />
            </el-form-item>
            <el-form-item label="维度" prop="embeddingDimensions">
              <el-input-number v-model="form.embeddingDimensions" :min="1" :step="1" :precision="0" controls-position="right" :disabled="embeddingDisabled" />
            </el-form-item>
          </div>
          <el-form-item label="Embeddings Path" prop="embeddingEmbeddingsPath">
            <el-input v-model="form.embeddingEmbeddingsPath" :disabled="embeddingDisabled" placeholder="/v1/embeddings" />
          </el-form-item>
        </div>
        <p class="note">向量维度需与 Milvus collection 的 embeddingDimension 一致；关闭向量检索时不会调用向量模型，以下字段可留空。</p>
      </div>

      <!-- 生图模型 -->
      <div v-show="activeTab === 'image'" class="pane">
        <div class="mode-label">图片加载模式</div>
        <div class="mode-options" role="radiogroup" aria-label="图片加载模式">
          <button
            type="button"
            role="radio"
            class="mode-option"
            :class="{ 'is-active': form.imageLoadMode === 'DIRECT' }"
            :aria-checked="form.imageLoadMode === 'DIRECT'"
            @click="form.imageLoadMode = 'DIRECT'"
          >
            <span class="mode-radio"></span>
            <span class="mode-copy">
              <span class="mode-name">直链访问</span>
              <span class="mode-desc">直接使用上游返回的图片链接，不占用本机存储；上游链接失效后图片将无法查看。</span>
            </span>
          </button>
          <button
            type="button"
            role="radio"
            class="mode-option"
            :class="{ 'is-active': form.imageLoadMode === 'LOCAL' }"
            :aria-checked="form.imageLoadMode === 'LOCAL'"
            @click="form.imageLoadMode = 'LOCAL'"
          >
            <span class="mode-radio"></span>
            <span class="mode-copy">
              <span class="mode-name">本系统存储</span>
              <span class="mode-desc">生成后下载到本机并返回本系统链接；上游链接失效后仍可查看。</span>
            </span>
          </button>
        </div>
        <el-form-item v-if="form.imageLoadMode === 'LOCAL'" label="本系统访问前缀" prop="imageLocalBaseUrl">
          <el-input v-model="form.imageLocalBaseUrl" placeholder="https://kloping.top/" />
        </el-form-item>

        <el-form-item label="Base URL">
          <el-input v-model="form.imageBaseUrl" placeholder="https://image.example.com" />
        </el-form-item>
        <el-form-item label="API Key">
          <el-input v-model="form.imageApiKey" type="password" show-password placeholder="留空或保持脱敏值表示不修改" />
        </el-form-item>
        <el-form-item label="模型">
          <el-input v-model="form.imageModel" placeholder="gpt-image-2.5" />
        </el-form-item>
        <p class="note">
          base-url 带不带 <code>/v1</code> 均可。配置后 AI 会调用 <code>/v1/images/generations</code> 生图，带参考图时调用 <code>/v1/images/edits</code>；是否走代理在「代理」分栏设置。
          本系统存储模式会经同一代理下载图片并落盘到 <code>./files/ai-images</code>，链接形如 <code>{前缀}/ai-images/yyyyMMdd/xxx.png</code>。
        </p>
      </div>

      <!-- 代理 -->
      <div v-show="activeTab === 'proxy'" class="pane">
        <div class="switch-row">
          <div class="switch-copy">
            <span class="switch-title">启用代理</span>
            <span class="switch-desc">仅支持 HTTP 代理（含 CONNECT 隧道），不支持 SOCKS；关闭时全部直连。</span>
          </div>
          <el-switch v-model="form.proxyEnabled" />
        </div>

        <div class="field-group" :class="{ 'is-disabled': !form.proxyEnabled }">
          <div class="field-pair proxy-address">
            <el-form-item label="代理主机">
              <el-input v-model="form.proxyHost" :disabled="!form.proxyEnabled" placeholder="127.0.0.1" />
            </el-form-item>
            <el-form-item label="端口">
              <el-input-number v-model="form.proxyPort" :min="0" :max="65535" :step="1" :precision="0" controls-position="right" :disabled="!form.proxyEnabled" />
            </el-form-item>
          </div>
          <div class="field-pair">
            <el-form-item label="用户名（可选）">
              <el-input v-model="form.proxyUser" :disabled="!form.proxyEnabled" placeholder="代理无需认证时留空" />
            </el-form-item>
            <el-form-item label="密码（可选）">
              <el-input v-model="form.proxyPassword" type="password" show-password :disabled="!form.proxyEnabled" placeholder="留空或保持脱敏值表示不修改" />
            </el-form-item>
          </div>
        </div>

        <div class="test-box">
          <div class="test-head">
            <span class="test-title">连通性测试</span>
            <span class="test-desc">保存前即可用当前填写的地址测试：经代理访问目标地址，收到响应即视为连通。</span>
          </div>
          <div class="test-bar">
            <el-input v-model="proxyTestUrl" placeholder="https://www.baidu.com/" clearable />
            <el-button :loading="proxyTesting" :disabled="!form.proxyHost.trim() || !form.proxyPort" @click="testProxy">测试代理</el-button>
          </div>
          <div v-if="proxyTestResult" class="test-result" :class="proxyTestResult.success ? 'is-ok' : 'is-fail'">
            <i class="bi" :class="proxyTestResult.success ? 'bi-check-circle' : 'bi-x-circle'"></i>
            <span class="test-result-text">{{ proxyTestResult.message }}</span>
            <span class="mono test-result-cost">{{ proxyTestResult.elapsedMs }} ms</span>
          </div>
        </div>

        <div class="usage-head">
          <span class="usage-title">各用途是否走代理</span>
          <span class="usage-hint">总开关打开后生效</span>
        </div>
        <div class="usage-list">
          <div v-for="u in proxyUsages" :key="u.key" class="usage-row">
            <div class="switch-copy">
              <span class="switch-title">{{ u.label }}</span>
              <span class="switch-desc">{{ u.desc }}</span>
            </div>
            <div class="usage-control">
              <span class="chip" :class="{ 'chip--ok': form.proxyEnabled && form[u.key] }">
                {{ form.proxyEnabled && form[u.key] ? '走代理' : '直连' }}
              </span>
              <el-switch v-model="form[u.key]" :disabled="!form.proxyEnabled" />
            </div>
          </div>
        </div>
        <p class="note">MCP 工具连接由 MCP 客户端在启动时自行维护，不受此代理配置控制。</p>
      </div>

      <!-- 其他 -->
      <div v-show="activeTab === 'other'" class="pane">
        <div class="switch-row">
          <div class="switch-copy">
            <span class="switch-title">启用 MCP 工具</span>
            <span class="switch-desc">关闭后 AI 对话不再下发 MCP 工具；博客工具与技能读取不受影响。</span>
          </div>
          <el-switch v-model="form.mcpEnabled" />
        </div>

        <el-alert
          v-if="form.mcpEnabled && runtime.mcpToolCount === 0"
          type="warning"
          :closable="false"
          show-icon
          class="pane-alert"
          title="当前未检测到可用的 MCP 工具，请检查 top.kloping.ai.mcp.servers 配置。"
        />

        <el-form-item label="网易云音乐解析上游地址">
          <el-input
            v-model="form.musicNeteaseBaseUrl"
            clearable
            :placeholder="runtime.defaultMusicNeteaseBaseUrl || 'http://119.45.132.231:5000'"
          >
            <template #append>
              <el-button :disabled="!form.musicNeteaseBaseUrl" @click="form.musicNeteaseBaseUrl = ''">用默认值</el-button>
            </template>
          </el-input>
        </el-form-item>
        <p class="note">
          用于 <code>/Search</code>（搜索）与 <code>/Song_V1</code>（直链、歌词、封面）。留空时回退到 application 配置中的
          <code>music.netease.base-url</code>（当前默认 <span class="mono">{{ runtime.defaultMusicNeteaseBaseUrl || '—' }}</span>）；是否走代理在「代理」分栏设置。
        </p>
      </div>

      <div class="form-actions">
        <el-button type="primary" :loading="saving" @click="saveConfig">保存配置</el-button>
        <el-button :disabled="saving" @click="loadConfig">重新读取</el-button>
        <span v-if="lastLoadedText" class="stamp">{{ lastLoadedText }}</span>
      </div>
    </el-form>
  </div>
</template>

<script setup lang="ts">
import {computed, onMounted, reactive, ref} from 'vue'
import type {FormInstance, FormRules} from 'element-plus'
import service from '@/axios'
import Cookie from 'js-cookie'
import {toast} from '@/utils/utils'

interface SystemConfigForm {
  vectorRetrievalEnabled: boolean
  mcpEnabled: boolean
  chatBaseUrl: string
  chatApiKey: string
  chatModel: string
  chatCompletionsPath: string
  chatTemperature: number
  embeddingBaseUrl: string
  embeddingApiKey: string
  embeddingModel: string
  embeddingEmbeddingsPath: string
  embeddingDimensions: number
  imageBaseUrl: string
  imageApiKey: string
  imageModel: string
  imageLoadMode: string
  imageLocalBaseUrl: string
  proxyEnabled: boolean
  proxyHost: string
  proxyPort: number
  proxyUser: string
  proxyPassword: string
  chatUseProxy: boolean
  embeddingUseProxy: boolean
  imageUseProxy: boolean
  musicUseProxy: boolean
  musicNeteaseBaseUrl: string
}

interface RuntimeInfo {
  vectorStoreAvailable: boolean
  fullContextDeployment: boolean
  mcpToolCount: number
  defaultMusicNeteaseBaseUrl: string
  updatedAt: number | null
}

interface ProxyTestResult {
  success: boolean
  elapsedMs: number
  status: number | null
  message: string
}

type TabKey = 'chat' | 'vector' | 'image' | 'proxy' | 'other'

interface ProxyUsageItem {
  key: 'chatUseProxy' | 'embeddingUseProxy' | 'imageUseProxy' | 'musicUseProxy'
  label: string
  desc: string
}

const SECRET_FIELDS = ['chatApiKey', 'embeddingApiKey', 'imageApiKey', 'proxyPassword'] as const

const emptyConfig = (): SystemConfigForm => ({
  vectorRetrievalEnabled: false,
  mcpEnabled: true,
  chatBaseUrl: '',
  chatApiKey: '',
  chatModel: '',
  chatCompletionsPath: '/v1/chat/completions',
  chatTemperature: 0.7,
  embeddingBaseUrl: '',
  embeddingApiKey: '',
  embeddingModel: '',
  embeddingEmbeddingsPath: '/v1/embeddings',
  embeddingDimensions: 1024,
  imageBaseUrl: '',
  imageApiKey: '',
  imageModel: 'gpt-image-2.5',
  imageLoadMode: 'DIRECT',
  imageLocalBaseUrl: '',
  proxyEnabled: false,
  proxyHost: '',
  proxyPort: 0,
  proxyUser: '',
  proxyPassword: '',
  chatUseProxy: true,
  embeddingUseProxy: true,
  imageUseProxy: true,
  musicUseProxy: false,
  musicNeteaseBaseUrl: '',
})

const emptyRuntime = (): RuntimeInfo => ({
  vectorStoreAvailable: false,
  fullContextDeployment: false,
  mcpToolCount: 0,
  defaultMusicNeteaseBaseUrl: '',
  updatedAt: null,
})

const tabs: { key: TabKey; label: string; hint: string }[] = [
  {key: 'chat', label: '对话模型', hint: '默认 AI 对话使用的 OpenAI 兼容模型，网站对话与 QQ 机器人共用。'},
  {key: 'vector', label: '向量检索', hint: '知识库检索方式与向量模型；关闭检索时直接填入全部知识文档。'},
  {key: 'image', label: '生图模型', hint: 'AI 生图与参考图编辑使用的 OpenAI 兼容服务。'},
  {key: 'proxy', label: '代理', hint: 'HTTP 代理地址、连通性测试，以及各用途是否经过代理。'},
  {key: 'other', label: '其他', hint: 'MCP 工具开关与网易云音乐解析上游地址。'},
]

const proxyUsages: ProxyUsageItem[] = [
  {key: 'chatUseProxy', label: '对话模型', desc: 'AI 对话与 QQ 机器人请求'},
  {key: 'embeddingUseProxy', label: '向量模型', desc: '知识库向量化与相似度检索'},
  {key: 'imageUseProxy', label: '生图模型', desc: '生图、改图与任务轮询请求'},
  {key: 'musicUseProxy', label: '音乐解析', desc: '网易云音乐上游 /Search 与 /Song_V1'},
]

const form = reactive<SystemConfigForm>(emptyConfig())
const runtime = ref<RuntimeInfo>(emptyRuntime())
const formRef = ref<FormInstance>()
const adminToken = ref(sessionStorage.getItem('admin-token') || '')
const configLoaded = ref(false)
const loading = ref(false)
const saving = ref(false)
const revealing = ref(false)
const reveal = ref(false)
const errorMessage = ref('')
const lastLoadedText = ref('')
const activeTab = ref<TabKey>('chat')

const proxyTestUrl = ref('https://www.baidu.com/')
const proxyTesting = ref(false)
const proxyTestResult = ref<ProxyTestResult | null>(null)

const currentTab = computed(() => tabs.find(tab => tab.key === activeTab.value) || tabs[0])
const embeddingDisabled = computed(() => !runtime.value.vectorStoreAvailable || !form.vectorRetrievalEnabled)

/** 部署级关闭向量库时，开关固定显示为关闭，避免误导管理员 */
const vectorEnabledView = computed({
  get: () => runtime.value.vectorStoreAvailable && form.vectorRetrievalEnabled,
  set: (value: boolean) => {
    form.vectorRetrievalEnabled = value
  },
})

const statusText = computed(() => {
  switch (activeTab.value) {
    case 'chat':
      return form.chatBaseUrl && form.chatModel ? '已配置' : '待配置'
    case 'vector':
      if (!runtime.value.vectorStoreAvailable) return '部署级关闭'
      return form.vectorRetrievalEnabled ? '向量检索' : '全量上下文'
    case 'image':
      if (!form.imageBaseUrl || !form.imageApiKey || !form.imageModel) return '未配置'
      return form.imageLoadMode === 'LOCAL' ? '本系统存储' : '直链访问'
    case 'proxy':
      return form.proxyEnabled ? `已启用 ${form.proxyHost || '—'}:${form.proxyPort || '—'}` : '直连'
    case 'other':
      return `MCP ${form.mcpEnabled ? '开' : '关'} · ${runtime.value.mcpToolCount} 个工具`
  }
  return ''
})

const statusChipClass = computed(() => {
  switch (activeTab.value) {
    case 'chat':
      return form.chatBaseUrl && form.chatModel ? 'chip--ok' : 'chip--seal'
    case 'vector':
      return runtime.value.vectorStoreAvailable && form.vectorRetrievalEnabled ? 'chip--ok' : ''
    case 'image':
      return form.imageBaseUrl && form.imageApiKey && form.imageModel ? 'chip--ok' : ''
    case 'proxy':
      return form.proxyEnabled ? 'chip--ok' : ''
    case 'other':
      return form.mcpEnabled && runtime.value.mcpToolCount > 0 ? 'chip--ok' : ''
  }
  return ''
})

function tabTone(key: TabKey): 'ok' | 'warn' | 'off' {
  switch (key) {
    case 'chat':
      return form.chatBaseUrl && form.chatModel ? 'ok' : 'warn'
    case 'vector':
      return runtime.value.vectorStoreAvailable && form.vectorRetrievalEnabled ? 'ok' : 'off'
    case 'image':
      return form.imageBaseUrl && form.imageApiKey && form.imageModel ? 'ok' : 'off'
    case 'proxy':
      return form.proxyEnabled ? 'ok' : 'off'
    case 'other':
      return form.mcpEnabled && runtime.value.mcpToolCount > 0 ? 'ok' : 'off'
  }
  return 'off'
}

/** 仅当部署允许且开启了向量检索时才校验向量模型字段 */
function vectorRequired(message: string) {
  return (_rule: any, value: any, callback: (error?: Error) => void) => {
    const effective = runtime.value.vectorStoreAvailable && form.vectorRetrievalEnabled
    if (!effective) return callback()
    if (value === null || value === undefined || String(value).trim() === '') return callback(new Error(message))
    callback()
  }
}

/** 选择本系统存储时必须填写合法的访问前缀 */
function localBaseUrlRequired(_rule: any, value: any, callback: (error?: Error) => void) {
  if (form.imageLoadMode !== 'LOCAL') return callback()
  const text = value === null || value === undefined ? '' : String(value).trim()
  if (!text) return callback(new Error('请输入本系统访问前缀'))
  if (!/^https?:\/\//i.test(text)) return callback(new Error('访问前缀需以 http:// 或 https:// 开头'))
  callback()
}

const rules: FormRules = {
  chatBaseUrl: [{required: true, message: '请输入对话 Base URL', trigger: 'blur'}],
  chatModel: [{required: true, message: '请输入对话模型', trigger: 'blur'}],
  chatCompletionsPath: [{required: true, message: '请输入对话路径', trigger: 'blur'}],
  chatTemperature: [{required: true, message: 'Temperature 必须在 0 到 2 之间', trigger: 'change'}],
  imageLocalBaseUrl: [{validator: localBaseUrlRequired, trigger: 'blur'}],
  embeddingBaseUrl: [{validator: vectorRequired('请输入向量 Base URL'), trigger: 'blur'}],
  embeddingApiKey: [{validator: vectorRequired('请输入向量 API Key'), trigger: 'blur'}],
  embeddingModel: [{validator: vectorRequired('请输入向量模型'), trigger: 'blur'}],
  embeddingEmbeddingsPath: [{validator: vectorRequired('请输入 Embeddings 路径'), trigger: 'blur'}],
  embeddingDimensions: [{validator: vectorRequired('请输入向量维度'), trigger: 'change'}],
}

function authHeaders() {
  const token = adminToken.value.trim()
  if (token) {
    sessionStorage.setItem('admin-token', token)
  } else {
    sessionStorage.removeItem('admin-token')
  }
  const headers: Record<string, string> = {}
  if (token) {
    headers.Authorization = `Bearer ${token}`
    headers.token = token
  } else {
    const cookieToken = Cookie.get('token')
    const cookieAuthorization = Cookie.get('authorization')
    if (cookieToken) headers.token = cookieToken
    if (cookieAuthorization) headers.Authorization = cookieAuthorization
  }
  return headers
}

function unwrapData(response: any): any {
  if (response && typeof response === 'object' && 'code' in response) {
    if (response.code !== 200) throw new Error(response.msg || '请求失败')
    return response.data
  }
  return response
}

function applyView(data: any) {
  const next = emptyConfig()
  const source = data?.config || {}
  for (const key of Object.keys(next) as (keyof SystemConfigForm)[]) {
    const value = source[key]
    if (value === undefined || value === null) continue
    ;(next as any)[key] = value
  }
  // 兼容历史配置或未知取值：只认 DIRECT / LOCAL，缺省回退直链
  next.imageLoadMode = String(next.imageLoadMode || 'DIRECT').toUpperCase() === 'LOCAL' ? 'LOCAL' : 'DIRECT'
  Object.assign(form, next)

  const info = data?.runtime || {}
  runtime.value = {
    vectorStoreAvailable: Boolean(info.vectorStoreAvailable),
    fullContextDeployment: Boolean(info.fullContextDeployment),
    mcpToolCount: Number(info.mcpToolCount ?? 0),
    defaultMusicNeteaseBaseUrl: info.defaultMusicNeteaseBaseUrl || '',
    updatedAt: info.updatedAt ?? null,
  }
}

function formatTime(timestamp: number | null) {
  if (!timestamp) return '—'
  return new Date(timestamp).toLocaleString('zh-CN', {hour12: false})
}

function isMasked(value: string) {
  return /\*{2,}/.test(value)
}

async function loadConfig() {
  loading.value = true
  errorMessage.value = ''
  try {
    const response = await service.get(`/adm/system/config${reveal.value ? '?reveal=true' : ''}`, {headers: authHeaders()})
    applyView(unwrapData(response))
    configLoaded.value = true
    lastLoadedText.value = `已读取 ${new Date().toLocaleTimeString('zh-CN', {hour12: false})}`
  } catch (error: any) {
    errorMessage.value = error?.message || error?.msg || '读取系统配置失败'
  } finally {
    loading.value = false
  }
}

async function toggleReveal() {
  reveal.value = !reveal.value
  revealing.value = true
  try {
    const response = await service.get(`/adm/system/config${reveal.value ? '?reveal=true' : ''}`, {headers: authHeaders()})
    applyView(unwrapData(response))
  } catch (error: any) {
    reveal.value = !reveal.value
    errorMessage.value = error?.message || error?.msg || '读取完整密钥失败'
  } finally {
    revealing.value = false
  }
}

async function testProxy() {
  if (!form.proxyHost.trim() || !form.proxyPort) {
    toast('请先填写代理主机和端口', 'warning')
    return
  }
  proxyTesting.value = true
  proxyTestResult.value = null
  try {
    const payload: Record<string, any> = {
      host: form.proxyHost.trim(),
      port: form.proxyPort,
      user: form.proxyUser,
      testUrl: proxyTestUrl.value.trim(),
    }
    if (form.proxyPassword && !isMasked(form.proxyPassword)) payload.password = form.proxyPassword
    const response = await service.post('/adm/system/proxy/test', payload, {headers: authHeaders()})
    const result = unwrapData(response) as ProxyTestResult
    proxyTestResult.value = result
    if (result?.success) toast('代理可用', 'success')
    else toast(result?.message || '代理不可用', 'error', 3500)
  } catch (error: any) {
    const message = error?.message || error?.msg || '代理测试失败'
    proxyTestResult.value = {success: false, elapsedMs: 0, status: null, message}
    toast(message, 'error', 3500)
  } finally {
    proxyTesting.value = false
  }
}

async function saveConfig() {
  if (!formRef.value) return
  const valid = await formRef.value.validate().catch((fields: any) => {
    // 校验失败时跳到出错字段所在分栏，避免错误提示藏在未激活的分栏里
    const keys = Object.keys(fields || {})
    if (keys.some(key => key.startsWith('embedding'))) activeTab.value = 'vector'
    else if (keys.some(key => key.startsWith('chat'))) activeTab.value = 'chat'
    return false
  })
  if (!valid) {
    toast('请检查表单填写', 'warning')
    return
  }
  if (form.proxyEnabled && (!form.proxyHost.trim() || !form.proxyPort || form.proxyPort > 65535)) {
    activeTab.value = 'proxy'
    toast('启用代理时请填写合法的代理主机和端口（1-65535）', 'warning')
    return
  }

  saving.value = true
  errorMessage.value = ''
  try {
    const payload: Record<string, any> = {...form}
    // 部署级关闭向量库时强制提交关闭状态，避免后端拒绝
    payload.vectorRetrievalEnabled = runtime.value.vectorStoreAvailable && form.vectorRetrievalEnabled
    for (const key of SECRET_FIELDS) {
      if (!payload[key] || isMasked(String(payload[key]))) delete payload[key]
    }
    const response = await service.put('/adm/system/config', payload, {headers: authHeaders()})
    applyView(unwrapData(response))
    toast('配置已更新', 'success')
    lastLoadedText.value = `已保存 ${new Date().toLocaleTimeString('zh-CN', {hour12: false})}`
  } catch (error: any) {
    errorMessage.value = error?.message || error?.msg || '更新系统配置失败'
  } finally {
    saving.value = false
  }
}

onMounted(loadConfig)
</script>
