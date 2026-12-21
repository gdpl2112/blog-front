<style scoped>
/* =============================================
   AI 画图：会话侧栏 + 画布消息流 + 画图设置
   沿用「玻璃 + 朱印」令牌，颜色全部走 design-tokens
   ============================================= */

.draw-page {
  height: calc(100vh - var(--nav-h) - 96px);
  min-height: 580px;
}

.draw-layout {
  position: relative;
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  height: 100%;
  border: 1px solid var(--glass-line);
  border-radius: var(--r-lg);
  background: var(--glass);
  box-shadow: var(--glass-shadow), var(--glass-inner);
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-sat));
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-sat));
  overflow: hidden;
}

/* ---------- 侧栏 ---------- */
.draw-sidebar {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--glass-thin);
  border-right: 1px solid var(--glass-line-2);
}

.sidebar-top {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: var(--gap-3) var(--gap-3) 0;
}

.new-chat-btn {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  border: 1px solid var(--glass-line-2);
  border-radius: var(--r-full);
  background: var(--glass-strong);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
  transition: border-color var(--dur) var(--ease), color var(--dur) var(--ease);
}

.new-chat-btn:hover {
  border-color: var(--seal);
  color: var(--seal);
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border: 1px solid transparent;
  border-radius: 50%;
  background: transparent;
  color: var(--ink-3);
  cursor: pointer;
  transition: color var(--dur) var(--ease), border-color var(--dur) var(--ease);
}

.icon-btn:hover:not(:disabled) {
  color: var(--seal);
  border-color: var(--rule-2);
}

.icon-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.sidebar-search {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: var(--gap-3);
  padding: 0 11px;
  height: 32px;
  border: 1px solid var(--rule);
  border-radius: 9px;
  background: var(--paper-2);
  color: var(--ink-3);
}

.sidebar-search i {
  font-size: 12px;
}

.sidebar-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: var(--text-xs);
}

.sidebar-search input::placeholder {
  color: var(--ink-3);
}

.conv-list {
  flex: 1;
  overflow-y: auto;
  padding: 0 6px 10px;
  scrollbar-width: thin;
}

.conv-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 10px;
  margin-bottom: 2px;
  border-radius: 10px;
  cursor: pointer;
  transition: background var(--dur) var(--ease);
}

.conv-item:hover {
  background: var(--glass-thin);
}

.conv-item.active {
  background: var(--seal-wash);
}

.conv-item.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 2px;
  border-radius: 2px;
  background: var(--seal);
}

.conv-main {
  flex: 1;
  min-width: 0;
}

.conv-title {
  font-size: var(--text-sm);
  color: var(--ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.conv-item.active .conv-title {
  color: var(--ink);
  font-weight: 600;
}

.conv-meta {
  margin-top: 2px;
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  letter-spacing: 0.03em;
  color: var(--ink-3);
}

.conv-actions {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
}

.conv-actions button {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-3);
  font-size: 12px;
  cursor: pointer;
  transition: color var(--dur) var(--ease), background var(--dur) var(--ease);
}

.conv-actions button:hover {
  color: var(--seal);
  background: var(--glass-thin);
}

.conv-empty {
  margin: var(--gap-5) 0;
  text-align: center;
  font-size: var(--text-xs);
  color: var(--ink-3);
}

/* ---------- 主区域 ---------- */
.draw-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.draw-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap-3);
  flex-shrink: 0;
  padding: var(--gap-3) var(--gap-5);
  border-bottom: 1px solid var(--glass-line-2);
}

.draw-title {
  min-width: 0;
}

.draw-title h4 {
  margin: 0 0 2px;
  font-family: var(--font-display);
  font-size: var(--text-md);
  letter-spacing: 0.03em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.draw-title small {
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  letter-spacing: 0.04em;
  color: var(--ink-3);
}

.draw-actions {
  display: flex;
  align-items: center;
  gap: var(--gap-2);
  flex-shrink: 0;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.points-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border: 1px solid var(--glass-line-2);
  border-radius: var(--r-full);
  background: var(--glass-thin);
  font-size: var(--text-xs);
  color: var(--ink-2);
  white-space: nowrap;
}

.points-chip i {
  color: var(--seal);
  font-size: 12px;
}

.points-chip strong {
  color: var(--ink);
  font-weight: 600;
}

.mobile-only {
  display: none;
}

/* ---------- 消息区 ---------- */
.draw-messages {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--gap-5) var(--gap-6) var(--gap-4);
  scrollbar-width: thin;
}

.config-warning {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 720px;
  margin: 0 auto var(--gap-4);
  padding: 9px 12px;
  border: 1px solid var(--rule-2);
  border-radius: var(--r-md);
  background: var(--paper-2);
  color: var(--ink-2);
  font-size: var(--text-xs);
}

.config-warning i {
  color: var(--seal);
}

.empty-draw {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100%;
  padding: var(--gap-6) var(--gap-4);
  text-align: center;
}

.empty-draw h5 {
  margin: 14px 0 6px;
  font-family: var(--font-display);
  font-size: var(--text-lg);
  font-weight: 600;
  letter-spacing: 0.06em;
}

.empty-draw p {
  max-width: 30em;
  margin: 0 0 var(--gap-5);
  font-size: var(--text-sm);
  line-height: 1.85;
  color: var(--ink-3);
}

.quick-prompts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
  max-width: 580px;
}

.quick-prompt-btn {
  padding: 7px 13px;
  font-family: var(--font-sans);
  font-size: var(--text-xs);
  color: var(--ink-2);
  background: transparent;
  border: 1px solid var(--rule-2);
  border-radius: 8px;
  cursor: pointer;
  transition: border-color var(--dur) var(--ease), color var(--dur) var(--ease);
}

.quick-prompt-btn:hover {
  border-color: var(--seal);
  color: var(--seal);
}

.msg-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: var(--gap-5);
}

.msg-row.user {
  justify-content: flex-end;
}

.avatar {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  border-radius: 50%;
  font-size: 13px;
}

.avatar-user {
  background: var(--ink);
  color: var(--on-ink);
}

.avatar-bot {
  background: linear-gradient(160deg, #cf4433 0%, var(--seal) 55%, #a82f22 100%);
  color: #fff;
  box-shadow: 0 6px 16px -8px rgba(192, 57, 43, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.3);
}

.msg-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-width: 82%;
}

.msg-col.user {
  align-items: flex-end;
}

.bubble {
  padding: 11px 14px;
  border-radius: var(--r-md);
  font-size: var(--text-sm);
  line-height: 1.75;
  word-break: break-word;
}

.bubble-user {
  background: var(--glass-strong);
  border: 1px solid var(--glass-line);
  color: var(--ink);
  box-shadow: 0 10px 26px -20px rgba(30, 38, 54, 0.4);
}

.bubble-bot {
  background: var(--glass-thin);
  border: 1px solid var(--glass-line-2);
  color: var(--ink);
}

.prompt-text {
  margin: 0;
  white-space: pre-wrap;
}

.ref-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 9px;
}

.ref-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 220px;
  padding: 3px 9px 3px 4px;
  border: 1px solid var(--rule);
  border-radius: 8px;
  background: var(--paper-2);
  color: var(--ink-2);
  font-size: var(--text-2xs);
  text-decoration: none;
}

.ref-chip:hover {
  border-color: var(--seal);
  color: var(--seal);
  text-decoration: none;
}

.ref-chip.is-expired {
  padding-left: 8px;
  color: var(--ink-3);
}

.ref-thumb {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  object-fit: cover;
  flex-shrink: 0;
}

.ref-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.msg-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 5px;
  font-family: var(--font-mono);
  font-size: var(--text-2xs);
  letter-spacing: 0.03em;
  color: var(--ink-3);
}

.meta-btn {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ink-3);
  font-size: 11px;
  cursor: pointer;
}

.meta-btn:hover {
  color: var(--seal);
}

.settings-line {
  padding: 1px 6px;
  border: 1px solid var(--rule);
  border-radius: 5px;
  background: var(--paper-2);
}

/* ---------- 图片网格 ---------- */
.image-grid {
  display: grid;
  gap: 12px;
  width: 100%;
  max-width: 660px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.image-grid.n-1 {
  grid-template-columns: minmax(0, 300px);
}

.image-grid.n-2 {
  grid-template-columns: repeat(2, minmax(0, 250px));
}

.image-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  aspect-ratio: 3 / 4;
  width: 100%;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--glass-line-2);
  border-radius: var(--r-md);
  background: var(--glass-thin);
  color: var(--ink-3);
  cursor: pointer;
  transition: border-color var(--dur) var(--ease), transform var(--dur) var(--ease);
}

.image-card img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.image-card:not(.is-expired):not(.is-loading):hover {
  border-color: var(--seal);
}

.image-card-mask {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(20, 23, 29, 0.32);
  color: #fff;
  font-size: 18px;
  opacity: 0;
  transition: opacity var(--dur) var(--ease);
}

.image-card:hover .image-card-mask {
  opacity: 1;
}

.image-card.is-expired {
  border-style: dashed;
  border-color: var(--rule-2);
  background: var(--paper-2);
  cursor: default;
}

.image-card.is-expired i {
  font-size: 22px;
  color: var(--ink-3);
}

.image-card.is-loading {
  cursor: default;
  background: var(--paper-2);
}

.expired-title {
  font-size: var(--text-sm);
  color: var(--ink-2);
}

.expired-sub {
  font-size: var(--text-xs);
  color: var(--ink-3);
}

.scroll-down-wrap {
  position: sticky;
  bottom: 4px;
  z-index: 5;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

.scroll-down-btn {
  pointer-events: auto;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--glass-line);
  border-radius: 50%;
  background: var(--glass-strong);
  color: var(--ink-2);
  box-shadow: 0 10px 22px -14px rgba(30, 38, 54, 0.6);
  cursor: pointer;
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.scroll-down-btn:hover {
  color: var(--seal);
}

/* ---------- 输入区 ---------- */
.draw-input-area {
  flex-shrink: 0;
  padding: var(--gap-3) var(--gap-5) var(--gap-4);
  border-top: 1px solid var(--glass-line-2);
}

.input-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap-3);
  margin-bottom: 8px;
}

.settings-summary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--rule-2);
  border-radius: var(--r-full);
  background: transparent;
  color: var(--ink-2);
  font-family: var(--font-sans);
  font-size: var(--text-2xs);
  cursor: pointer;
  transition: border-color var(--dur) var(--ease), color var(--dur) var(--ease);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-summary:hover {
  border-color: var(--seal);
  color: var(--seal);
}

.cost-hint {
  font-size: var(--text-2xs);
  color: var(--ink-3);
  white-space: nowrap;
}

.cost-hint strong {
  color: var(--seal);
  font-weight: 600;
}

.attach-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.attach-item {
  position: relative;
  width: 54px;
  height: 54px;
  border: 1px solid var(--rule);
  border-radius: 8px;
  overflow: hidden;
}

.attach-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.attach-remove {
  position: absolute;
  top: 1px;
  right: 1px;
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border: 0;
  border-radius: 50%;
  background: rgba(22, 24, 26, 0.8);
  color: #fff;
  font-size: 10px;
  line-height: 1;
  cursor: pointer;
}

.input-row {
  display: flex;
  gap: 10px;
  align-items: flex-end;
}

.input-row textarea {
  flex: 1;
  min-height: 62px;
  padding: 10px 12px;
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--ink);
  background: var(--glass-thin);
  border: 1px solid var(--glass-line-2);
  border-radius: var(--r-md);
  resize: vertical;
  outline: none;
  transition: border-color var(--dur) var(--ease), background var(--dur) var(--ease);
}

.input-row textarea:focus {
  border-color: var(--glass-line);
  background: var(--glass-strong);
  box-shadow: 0 0 0 4px var(--focus-ring);
}

.input-row textarea::placeholder {
  color: var(--ink-3);
}

.draw-send-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 42px;
  padding: 0 18px;
  flex-shrink: 0;
  border: 1px solid var(--ink);
  border-radius: 10px;
  background: var(--ink);
  color: var(--on-ink);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  font-weight: 500;
  letter-spacing: 0.03em;
  cursor: pointer;
  transition: background var(--dur) var(--ease), border-color var(--dur) var(--ease), color var(--dur) var(--ease);
}

.draw-send-btn:hover:not(:disabled) {
  background: var(--seal);
  border-color: var(--seal);
  color: #fff;
}

.draw-send-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn-spinner {
  width: 12px;
  height: 12px;
  border: 1.5px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.input-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap-3);
  margin-top: 8px;
}

.input-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tool-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--rule-2);
  border-radius: 8px;
  background: transparent;
  color: var(--ink-2);
  font-family: var(--font-sans);
  font-size: var(--text-2xs);
  cursor: pointer;
  transition: border-color var(--dur) var(--ease), color var(--dur) var(--ease);
}

.tool-btn:hover:not(:disabled) {
  border-color: var(--ink);
  color: var(--ink);
}

.tool-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.input-hint {
  font-size: var(--text-2xs);
  color: var(--ink-3);
  white-space: nowrap;
}

/* ---------- 弹层 ---------- */
.overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--gap-4);
  background: rgba(22, 24, 26, 0.46);
}

[data-theme="dark"] .overlay {
  background: rgba(0, 0, 0, 0.62);
}

.dialog-card {
  width: 100%;
  max-width: 400px;
  padding: var(--gap-5);
  background: var(--glass-strong);
  border: 1px solid var(--glass-line);
  border-radius: var(--r-lg);
  box-shadow: var(--glass-shadow), var(--glass-inner);
  backdrop-filter: blur(32px) saturate(180%);
  -webkit-backdrop-filter: blur(32px) saturate(180%);
}

.dialog-card h4 {
  margin: 0 0 8px;
  font-family: var(--font-display);
  font-size: var(--text-md);
}

.dialog-card p {
  margin: 0 0 var(--gap-4);
  font-size: var(--text-sm);
  color: var(--ink-2);
}

.dialog-input {
  width: 100%;
  height: 36px;
  margin-bottom: var(--gap-4);
  padding: 0 11px;
  border: 1px solid var(--rule-2);
  border-radius: 9px;
  background: var(--paper-2);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  outline: none;
}

.dialog-input:focus {
  border-color: var(--seal);
  box-shadow: 0 0 0 3px var(--focus-ring);
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

/* ---------- 画图设置弹窗 ---------- */
.settings-modal {
  width: min(760px, 100%);
  max-height: 88vh;
  overflow-y: auto;
  padding: 24px 28px 22px;
  background: var(--glass-strong);
  border: 1px solid var(--glass-line);
  border-radius: var(--r-lg);
  box-shadow: var(--glass-shadow), var(--glass-inner);
  backdrop-filter: blur(32px) saturate(180%);
  -webkit-backdrop-filter: blur(32px) saturate(180%);
}

.settings-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--gap-4);
}

.settings-head h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-lg);
  letter-spacing: 0.04em;
}

.modal-close {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--glass-line-2);
  border-radius: 50%;
  background: var(--glass-thin);
  color: var(--ink-2);
  font-size: 12px;
  cursor: pointer;
  transition: color var(--dur) var(--ease), border-color var(--dur) var(--ease);
}

.modal-close:hover {
  color: var(--seal);
  border-color: var(--seal);
}

.settings-section {
  margin-bottom: var(--gap-4);
  min-width: 0;
}

.section-label {
  margin-bottom: 7px;
  font-size: var(--text-xs);
  letter-spacing: 0.03em;
  color: var(--ink-2);
}

.pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 5px;
  border: 1px solid var(--glass-line-2);
  border-radius: var(--r-md);
  background: var(--paper-2);
}

.pill {
  flex: 1;
  min-width: 44px;
  height: 34px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--ink-2);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  cursor: pointer;
  transition: all var(--dur) var(--ease);
}

.pill:hover {
  color: var(--ink);
}

.pill.is-active {
  background: var(--glass-strong);
  border-color: var(--glass-line);
  color: var(--ink);
  font-weight: 600;
  box-shadow: 0 8px 18px -14px rgba(30, 38, 54, 0.5);
}

.custom-count-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 9px;
}

.custom-count-label {
  font-size: var(--text-xs);
  color: var(--ink-2);
}

.custom-input {
  width: 78px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--rule-2);
  border-radius: 8px;
  background: var(--paper-2);
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  outline: none;
}

.custom-input:focus {
  border-color: var(--seal);
  box-shadow: 0 0 0 3px var(--focus-ring);
}

.custom-count-hint {
  font-size: var(--text-2xs);
  color: var(--ink-3);
}

.ratio-row {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 7px;
}

.ratio-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 68px;
  padding: 0;
  border: 1px solid var(--glass-line-2);
  border-radius: var(--r-md);
  background: var(--paper-2);
  color: var(--ink-2);
  cursor: pointer;
  transition: border-color var(--dur) var(--ease), color var(--dur) var(--ease), background var(--dur) var(--ease);
}

.ratio-card i {
  font-size: 17px;
}

.ratio-card:hover {
  border-color: var(--ink-3);
  color: var(--ink);
}

.ratio-card.is-active {
  border-color: var(--seal);
  background: var(--seal-wash);
  color: var(--seal);
}

.ratio-glyph {
  display: block;
  border: 1.5px solid currentColor;
  border-radius: 2px;
  box-sizing: border-box;
}

.ratio-label {
  font-size: var(--text-2xs);
  line-height: 1;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 var(--gap-5);
}

.seg {
  display: flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--glass-line-2);
  border-radius: var(--r-md);
  background: var(--paper-2);
}

.seg button {
  flex: 1;
  height: 32px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--ink-2);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  cursor: pointer;
  transition: all var(--dur) var(--ease);
}

.seg button:hover {
  color: var(--ink);
}

.seg button.is-active {
  background: var(--glass-strong);
  border-color: var(--glass-line);
  color: var(--ink);
  font-weight: 600;
  box-shadow: 0 8px 18px -14px rgba(30, 38, 54, 0.5);
}

.settings-select {
  width: 100%;
  height: 40px;
  padding: 0 11px;
  border: 1px solid var(--glass-line-2);
  border-radius: var(--r-md);
  background: var(--paper-2);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
  outline: none;
  cursor: pointer;
}

.settings-select:focus {
  border-color: var(--seal);
  box-shadow: 0 0 0 3px var(--focus-ring);
}

.settings-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap-4);
  margin-top: var(--gap-2);
  padding-top: var(--gap-4);
  border-top: 1px solid var(--rule);
}

.settings-summary-text {
  font-size: var(--text-xs);
  color: var(--ink-3);
  line-height: 1.7;
  min-width: 0;
  word-break: break-word;
}

.settings-foot-right {
  display: flex;
  align-items: center;
  gap: var(--gap-4);
  flex-shrink: 0;
}

.settings-cost {
  font-size: var(--text-sm);
  color: var(--seal);
  font-weight: 600;
  white-space: nowrap;
}

.settings-done {
  height: 36px;
  padding: 0 22px;
  border-radius: var(--r-full);
}

/* ---------- 大图预览 ---------- */
.lightbox-overlay {
  z-index: 1100;
}

.lightbox {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: min(92vw, 1000px);
  max-height: 90vh;
}

.lightbox img {
  max-width: 100%;
  max-height: calc(90vh - 56px);
  object-fit: contain;
  border-radius: var(--r-md);
  box-shadow: var(--glass-shadow);
}

.lightbox-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap-3);
}

.lightbox-name {
  font-size: var(--text-xs);
  color: #fff;
  opacity: 0.85;
}

.lightbox-actions {
  display: flex;
  gap: 8px;
}

@media (max-width: 860px) {
  .draw-page {
    height: calc(100vh - var(--nav-h) - 80px);
  }

  .draw-layout {
    grid-template-columns: 1fr;
  }

  .draw-sidebar {
    display: none;
    position: absolute;
    z-index: 30;
    top: 0;
    bottom: 0;
    left: 0;
    width: 264px;
    background: var(--glass-strong);
    box-shadow: var(--glass-shadow);
  }

  .draw-sidebar.mobile-open {
    display: flex;
  }

  .mobile-only {
    display: inline-flex;
  }

  .draw-header {
    padding: var(--gap-3) var(--gap-3);
    flex-wrap: wrap;
  }

  .draw-actions {
    width: 100%;
    justify-content: flex-start;
  }

  .draw-messages {
    padding: var(--gap-4) var(--gap-3) var(--gap-3);
  }

  .msg-col {
    max-width: 88%;
  }

  .image-grid,
  .image-grid.n-2 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .draw-input-area {
    padding: var(--gap-3);
  }

  .input-hint {
    display: none;
  }

  .settings-modal {
    padding: 18px 16px 16px;
  }

  .ratio-row {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .settings-grid {
    grid-template-columns: 1fr;
  }
}
</style>

<template>
  <div class="draw-page ink-in">
    <div class="draw-layout">
      <!-- 会话侧栏 -->
      <aside class="draw-sidebar" :class="{ 'mobile-open': mobileSidebarOpen }">
        <div class="sidebar-top">
          <button type="button" class="new-chat-btn" @click="newConversation">
            <i class="bi bi-plus-lg"></i> 新对话
          </button>
          <button type="button" class="icon-btn" title="删除当前对话" :disabled="!currentConversationId" @click="askDeleteCurrent">
            <i class="bi bi-trash"></i>
          </button>
        </div>
        <div class="sidebar-search">
          <i class="bi bi-search"></i>
          <input v-model="searchKeyword" type="text" placeholder="搜索对话" aria-label="搜索对话" />
        </div>
        <div class="conv-list">
          <div
            v-for="conv in filteredConversations"
            :key="conv.id"
            class="conv-item"
            :class="{ active: conv.id === currentConversationId }"
            @click="selectConversation(conv.id)"
          >
            <div class="conv-main">
              <div class="conv-title">{{ conv.title || '未命名会话' }}</div>
              <div class="conv-meta">{{ formatConvTime(conv.updateTime) }}</div>
            </div>
            <div v-if="conv.id === currentConversationId" class="conv-actions">
              <button type="button" title="重命名" @click.stop="openRename(conv)"><i class="bi bi-pencil"></i></button>
              <button type="button" title="删除" @click.stop="askDelete(conv)"><i class="bi bi-trash"></i></button>
            </div>
          </div>
          <p v-if="filteredConversations.length === 0" class="conv-empty">
            {{ searchKeyword.trim() ? '没有匹配的对话' : '还没有画图记录' }}
          </p>
        </div>
      </aside>

      <!-- 主区域 -->
      <section class="draw-main">
        <header class="draw-header">
          <div class="draw-title">
            <h4>{{ currentTitle }}</h4>
            <small>{{ messages.length }} 条消息 · 图片保留 {{ meta?.expireDays ?? 7 }} 天</small>
          </div>
          <div class="draw-actions">
            <button type="button" class="btn btn--sm btn--ghost mobile-only" @click="mobileSidebarOpen = !mobileSidebarOpen" title="会话列表">
              <i class="bi bi-layout-sidebar"></i>
            </button>
            <span class="points-chip" title="AI 积分">
              <i class="bi bi-coin"></i>
              <strong class="mono">{{ points.balance }}</strong> 积分
            </span>
            <button
              type="button"
              class="btn btn--sm"
              :class="{ 'btn--seal': !points.checkedInToday }"
              :disabled="checkingIn || points.checkedInToday"
              @click="checkIn"
            >
              <i class="bi" :class="points.checkedInToday ? 'bi-check2-circle' : 'bi-calendar-check'"></i>
              {{ points.checkedInToday ? `今日已签到 +${points.lastCheckinAmount || 0}` : '签到领 30~60 积分' }}
            </button>
            <button type="button" class="btn btn--sm btn--ghost" @click="showSettings = true" title="画图设置">
              <i class="bi bi-sliders"></i> 画图设置
            </button>
          </div>
        </header>

        <div class="draw-messages" ref="messagesEl" @scroll="onMessagesScroll">
          <div v-if="meta && !meta.imageConfigured" class="config-warning">
            <i class="bi bi-exclamation-circle"></i>
            <span>生图服务尚未配置，请联系管理员在「系统配置 → 生图模型」中填写 Base URL、API Key 与模型。</span>
          </div>

          <!-- 空状态 -->
          <div v-if="!loadingMessages && messages.length === 0 && !generating" class="empty-draw">
            <span class="seal seal--lg">画</span>
            <h5>开始新的画图</h5>
            <p>描述你想生成的画面，也可以上传参考图；每日签到可领取 30~60 AI 积分，生成的图片保留 {{ meta?.expireDays ?? 7 }} 天。</p>
            <div class="quick-prompts">
              <button v-for="item in quickPrompts" :key="item" type="button" class="quick-prompt-btn" @click="useQuickPrompt(item)">{{ item }}</button>
            </div>
          </div>

          <!-- 消息 -->
          <template v-for="msg in messages" :key="msg.id">
            <div v-if="msg.role === 'user'" class="msg-row user">
              <div class="msg-col user">
                <div class="bubble bubble-user">
                  <p class="prompt-text">{{ msg.content }}</p>
                  <div v-if="msg.images && msg.images.length" class="ref-list">
                    <template v-for="(img, idx) in msg.images" :key="idx">
                      <a v-if="!img.expired" class="ref-chip" :href="img.url" target="_blank" rel="noopener" @click.prevent="openLightbox(img)">
                        <img :src="img.url" alt="" class="ref-thumb" />
                        <span class="ref-name">{{ img.name || '参考图' }}</span>
                      </a>
                      <span v-else class="ref-chip is-expired">
                        <i class="bi bi-clock"></i>
                        <span class="ref-name">{{ img.name || '参考图' }} · 已过期</span>
                      </span>
                    </template>
                  </div>
                </div>
                <div class="msg-meta">
                  <span>{{ formatMsgTime(msg.createTime) }}</span>
                  <button type="button" class="meta-btn" title="复制提示词" @click="copyText(msg.content)"><i class="bi bi-clipboard"></i></button>
                </div>
              </div>
              <div class="avatar avatar-user"><i class="bi bi-person"></i></div>
            </div>

            <div v-else class="msg-row assistant">
              <div class="avatar avatar-bot"><i class="bi bi-robot"></i></div>
              <div class="msg-col bot">
                <div v-if="msg.images && msg.images.length" class="image-grid" :class="'n-' + Math.min(msg.images.length, 4)">
                  <template v-for="img in msg.images" :key="img.id">
                    <div v-if="img.expired" class="image-card is-expired">
                      <i class="bi bi-clock"></i>
                      <span class="expired-title">图片已过期</span>
                      <span class="expired-sub">图片已无法打开</span>
                    </div>
                    <button v-else type="button" class="image-card" @click="openLightbox(img)">
                      <img :src="img.url" alt="AI 生成图片" loading="lazy" />
                      <span class="image-card-mask"><i class="bi bi-arrows-fullscreen"></i></span>
                    </button>
                  </template>
                </div>
                <div v-else-if="msg.content" class="bubble bubble-bot">{{ msg.content }}</div>
                <div class="msg-meta">
                  <span v-if="msg.settings" class="settings-line">{{ summarizeSettings(msg.settings) }}</span>
                  <span>{{ formatMsgTime(msg.createTime) }}</span>
                </div>
              </div>
            </div>
          </template>

          <!-- 生成中 -->
          <div v-if="generating" class="msg-row assistant">
            <div class="avatar avatar-bot"><i class="bi bi-robot"></i></div>
            <div class="msg-col bot">
              <div class="image-grid" :class="'n-' + Math.min(pendingCount, 4)">
                <div v-for="i in pendingCount" :key="i" class="image-card is-loading">
                  <span class="loading-ring"></span>
                  <span class="expired-sub">绘制中…</span>
                </div>
              </div>
              <div class="msg-meta"><span>正在绘制 {{ pendingCount }} 张图片，通常需要 30~60 秒…</span></div>
            </div>
          </div>

          <div v-if="!atBottom && messages.length > 0" class="scroll-down-wrap">
            <button type="button" class="scroll-down-btn" title="回到底部" @click="scrollToBottom(true)">
              <i class="bi bi-arrow-down"></i>
            </button>
          </div>
        </div>

        <!-- 输入区 -->
        <div class="draw-input-area">
          <div class="input-meta">
            <button type="button" class="settings-summary" @click="showSettings = true" title="打开画图设置">
              <i class="bi bi-sliders2"></i>
              <span>{{ settingsSummary }}</span>
            </button>
            <span class="cost-hint">本次预计 <strong class="mono">{{ costPreview }}</strong> 积分</span>
          </div>

          <div v-if="attachments.length" class="attach-row">
            <div v-for="item in attachments" :key="item.id" class="attach-item">
              <img :src="item.dataUrl" :alt="item.name" />
              <button type="button" class="attach-remove" aria-label="移除参考图" @click="removeAttachment(item.id)">×</button>
            </div>
          </div>

          <div class="input-row">
            <textarea
              ref="textareaEl"
              v-model="prompt"
              rows="3"
              placeholder="描述你想画的内容，例如：赛博朋克风格的城市夜景，霓虹雨夜，电影感构图…"
              :disabled="generating"
              @keydown.enter.exact.prevent="sendPrompt"
              @keydown.enter.shift.exact.prevent="prompt += '\n'"
            ></textarea>
            <button type="button" class="draw-send-btn" :disabled="generating || !prompt.trim()" @click="sendPrompt">
              <span v-if="generating"><span class="btn-spinner"></span> 绘制中</span>
              <span v-else><i class="bi bi-stars"></i> 开始画图</span>
            </button>
          </div>

          <div class="input-foot">
            <div class="input-tools">
              <button type="button" class="tool-btn" :disabled="generating" @click="triggerUpload">
                <i class="bi bi-paperclip"></i> 参考图（最多 {{ MAX_REF_IMAGES }} 张）
              </button>
              <input ref="fileInputEl" type="file" accept="image/*" multiple class="d-none" @change="onFileChange" />
              <button type="button" class="tool-btn" @click="showSettings = true">
                <i class="bi bi-sliders"></i> 画图设置
              </button>
            </div>
            <span class="input-hint">Enter 发送 · Shift+Enter 换行 · 每张 {{ meta?.costPerImage ?? 10 }} 积分</span>
          </div>
        </div>
      </section>
    </div>

    <!-- 画图设置 -->
    <div v-if="showSettings" class="overlay" @click.self="showSettings = false">
      <div class="settings-modal" role="dialog" aria-modal="true" aria-label="画图设置">
        <div class="settings-head">
          <h3>画图设置</h3>
          <button type="button" class="modal-close" aria-label="关闭" @click="showSettings = false"><i class="bi bi-x-lg"></i></button>
        </div>

        <div class="settings-section">
          <div class="section-label">生成数量</div>
          <div class="pill-row">
            <button
              v-for="n in COUNT_OPTIONS"
              :key="n"
              type="button"
              class="pill"
              :class="{ 'is-active': !settings.customCount && settings.count === n }"
              @click="selectCount(n)"
            >{{ n }}</button>
            <button type="button" class="pill" :class="{ 'is-active': settings.customCount }" @click="selectCustomCount">自定义</button>
          </div>
          <div v-if="settings.customCount" class="custom-count-row">
            <span class="custom-count-label">自定义张数</span>
            <input v-model.number="settings.count" class="custom-input" type="number" min="1" :max="MAX_COUNT" />
            <span class="custom-count-hint">1–{{ MAX_COUNT }} 张，每张 {{ meta?.costPerImage ?? 10 }} 积分</span>
          </div>
        </div>

        <div class="settings-section">
          <div class="section-label">画面比例</div>
          <div class="ratio-row">
            <button
              v-for="r in RATIO_OPTIONS"
              :key="r.value"
              type="button"
              class="ratio-card"
              :class="{ 'is-active': settings.aspectRatio === r.value }"
              @click="settings.aspectRatio = r.value"
            >
              <i v-if="r.value === 'auto'" class="bi bi-magic"></i>
              <span v-else class="ratio-glyph" :style="ratioGlyphStyle(r.value)"></span>
              <span class="ratio-label">{{ r.label }}</span>
            </button>
          </div>
        </div>

        <div class="settings-grid">
          <div class="settings-section">
            <div class="section-label">背景</div>
            <div class="seg">
              <button
                v-for="o in BACKGROUND_OPTIONS"
                :key="o.value"
                type="button"
                :class="{ 'is-active': settings.background === o.value }"
                @click="settings.background = o.value"
              >{{ o.label }}</button>
            </div>
          </div>
          <div class="settings-section">
            <div class="section-label">代理池</div>
            <div class="seg">
              <button type="button" :class="{ 'is-active': settings.proxyPool }" @click="settings.proxyPool = true">开启</button>
              <button type="button" :class="{ 'is-active': !settings.proxyPool }" @click="settings.proxyPool = false">不开启</button>
            </div>
          </div>
          <div class="settings-section">
            <div class="section-label">模型</div>
            <select v-model="settings.model" class="settings-select" aria-label="模型">
              <option v-for="m in availableModels" :key="m" :value="m">{{ m }}</option>
            </select>
          </div>
          <div class="settings-section">
            <div class="section-label">生成动图</div>
            <div class="seg">
              <button type="button" :class="{ 'is-active': settings.animated }" @click="settings.animated = true">开启</button>
              <button type="button" :class="{ 'is-active': !settings.animated }" @click="settings.animated = false">不开启</button>
            </div>
          </div>
          <div class="settings-section">
            <div class="section-label">分辨率</div>
            <div class="seg">
              <button
                v-for="o in RESOLUTION_OPTIONS"
                :key="o.value"
                type="button"
                :class="{ 'is-active': settings.resolution === o.value }"
                @click="settings.resolution = o.value"
              >{{ o.label }}</button>
            </div>
          </div>
          <div class="settings-section">
            <div class="section-label">质量</div>
            <div class="seg">
              <button
                v-for="o in QUALITY_OPTIONS"
                :key="o.value"
                type="button"
                :class="{ 'is-active': settings.quality === o.value }"
                @click="settings.quality = o.value"
              >{{ o.label }}</button>
            </div>
          </div>
        </div>

        <div class="settings-foot">
          <span class="settings-summary-text">{{ settingsSummary }}</span>
          <div class="settings-foot-right">
            <span class="settings-cost"><strong class="mono">{{ costPreview }}</strong> 积分</span>
            <button type="button" class="btn btn--solid settings-done" @click="showSettings = false">完成</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 大图预览 -->
    <div v-if="lightbox" class="overlay lightbox-overlay" @click.self="lightbox = null">
      <div class="lightbox">
        <img :src="lightbox.url" alt="AI 生成图片" />
        <div class="lightbox-foot">
          <span class="lightbox-name">{{ lightbox.name || 'AI 生成图片' }}</span>
          <div class="lightbox-actions">
            <a class="btn btn--sm" :href="lightbox.url" target="_blank" rel="noopener"><i class="bi bi-box-arrow-up-right"></i> 新窗口打开</a>
            <button type="button" class="btn btn--sm" @click="lightbox = null">关闭</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 重命名 -->
    <div v-if="renameTarget" class="overlay" @click.self="renameTarget = null">
      <div class="dialog-card" role="dialog" aria-modal="true" aria-label="重命名对话">
        <h4>重命名对话</h4>
        <p>输入新的对话标题（最多 60 字）。</p>
        <input v-model="renameTitle" class="dialog-input" type="text" maxlength="60" placeholder="对话标题" @keyup.enter="confirmRename" />
        <div class="dialog-actions">
          <button type="button" class="btn btn--sm" @click="renameTarget = null">取消</button>
          <button type="button" class="btn btn--sm btn--solid" :disabled="!renameTitle.trim()" @click="confirmRename">保存</button>
        </div>
      </div>
    </div>

    <!-- 删除确认 -->
    <div v-if="deleteTarget" class="overlay" @click.self="deleteTarget = null">
      <div class="dialog-card" role="dialog" aria-modal="true" aria-label="删除对话">
        <h4>删除对话</h4>
        <p>确定删除「{{ deleteTarget.title || '未命名会话' }}」？其中的消息和图片将一并清除，无法恢复。</p>
        <div class="dialog-actions">
          <button type="button" class="btn btn--sm" @click="deleteTarget = null">取消</button>
          <button type="button" class="btn btn--sm btn--seal" @click="confirmDelete">删除</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {computed, nextTick, onMounted, reactive, ref, watch} from 'vue'
import service from '@/axios'
import {toast} from '@/utils/utils'

interface DrawSettings {
  count: number
  customCount: boolean
  aspectRatio: string
  background: 'default' | 'transparent'
  proxyPool: boolean
  model: string
  animated: boolean
  resolution: 'auto' | '1K'
  quality: 'auto' | 'low' | 'medium' | 'high'
}

interface DrawMeta {
  model: string
  imageConfigured: boolean
  costPerImage: number
  expireDays: number
}

interface PointsState {
  balance: number
  totalEarned: number
  totalSpent: number
  lastCheckinDate: string | null
  checkedInToday: boolean
  lastCheckinAmount: number
  today: string
}

interface DrawImage {
  id: number
  url: string
  name?: string | null
  expireAt: number
  expired: boolean
  cleaned?: boolean
}

interface DrawMessage {
  id: number | string
  role: 'user' | 'assistant'
  content: string
  settings?: Record<string, any> | null
  createTime: number
  images: DrawImage[]
}

interface Conversation {
  id: number
  title: string
  messageCount: number
  createTime: number
  updateTime: number
}

interface RefAttachment {
  id: string
  name: string
  mimeType: string
  dataUrl: string
}

const MAX_COUNT = 10
const MAX_REF_IMAGES = 4
const MAX_REF_BYTES = 5 * 1024 * 1024
const SETTINGS_STORAGE_KEY = 'ai-draw-settings'

const COUNT_OPTIONS = [1, 2, 3, 4, 5, 8, 10]
const RATIO_OPTIONS = [
  {value: 'auto', label: '自动'},
  {value: '1:1', label: '1:1'},
  {value: '2:3', label: '2:3'},
  {value: '3:2', label: '3:2'},
  {value: '3:4', label: '3:4'},
  {value: '4:3', label: '4:3'},
  {value: '9:16', label: '9:16'},
  {value: '16:9', label: '16:9'},
]
const BACKGROUND_OPTIONS = [
  {value: 'default', label: '默认'},
  {value: 'transparent', label: '透明'},
] as const
const RESOLUTION_OPTIONS = [
  {value: 'auto', label: '自动'},
  {value: '1K', label: '1K'},
] as const
const QUALITY_OPTIONS = [
  {value: 'auto', label: '自动'},
  {value: 'low', label: '低'},
  {value: 'medium', label: '中'},
  {value: 'high', label: '高'},
] as const
const QUALITY_LABELS: Record<string, string> = {auto: '自动', low: '低', medium: '中', high: '高'}
const RATIO_LABELS: Record<string, string> = {auto: '自动比例', '1:1': '1:1', '2:3': '2:3', '3:2': '3:2', '3:4': '3:4', '4:3': '4:3', '9:16': '9:16', '16:9': '16:9'}

const quickPrompts = [
  '雨夜霓虹的赛博朋克街景',
  '水彩风格的橘猫头像',
  '国风山水海报，留白构图',
  '极简几何品牌标志',
]

const defaultSettings = (): DrawSettings => ({
  count: 1,
  customCount: false,
  aspectRatio: 'auto',
  background: 'default',
  proxyPool: false,
  model: '',
  animated: false,
  resolution: 'auto',
  quality: 'auto',
})

function loadStoredSettings(): DrawSettings {
  const base = defaultSettings()
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return base
    const merged = {...base, ...parsed}
    merged.count = Math.max(1, Math.min(MAX_COUNT, Number(merged.count) || 1))
    merged.customCount = Boolean(merged.customCount)
    merged.proxyPool = Boolean(merged.proxyPool)
    merged.animated = Boolean(merged.animated)
    return merged
  } catch {
    return base
  }
}

const settings = reactive<DrawSettings>(loadStoredSettings())
const meta = ref<DrawMeta | null>(null)
const points = ref<PointsState>({
  balance: 0, totalEarned: 0, totalSpent: 0, lastCheckinDate: null,
  checkedInToday: false, lastCheckinAmount: 0, today: '',
})
const conversations = ref<Conversation[]>([])
const currentConversationId = ref<number | null>(null)
const messages = ref<DrawMessage[]>([])
const prompt = ref('')
const attachments = ref<RefAttachment[]>([])
const searchKeyword = ref('')
const loadingMessages = ref(false)
const generating = ref(false)
const pendingCount = ref(0)
const checkingIn = ref(false)
const showSettings = ref(false)
const lightbox = ref<DrawImage | null>(null)
const renameTarget = ref<Conversation | null>(null)
const renameTitle = ref('')
const deleteTarget = ref<Conversation | null>(null)
const mobileSidebarOpen = ref(false)
const atBottom = ref(true)
const messagesEl = ref<HTMLElement | null>(null)
const textareaEl = ref<HTMLTextAreaElement | null>(null)
const fileInputEl = ref<HTMLInputElement | null>(null)

watch(settings, value => {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(value))
  } catch {
    // 隐私模式等场景下写入失败不影响使用
  }
}, {deep: true})

const availableModels = computed(() => {
  const list = [meta.value?.model, 'image-2.6', settings.model].filter(Boolean) as string[]
  return [...new Set(list)]
})

const effectiveCount = computed(() => {
  const raw = Number(settings.count) || 1
  return settings.customCount ? Math.max(1, Math.min(MAX_COUNT, Math.round(raw))) : settings.count
})

const costPreview = computed(() => effectiveCount.value * (meta.value?.costPerImage || 10))

const settingsSummary = computed(() => {
  const parts: string[] = []
  parts.push(RATIO_LABELS[settings.aspectRatio] || '自动比例')
  if (settings.background === 'transparent') parts.push('透明背景')
  if (settings.quality !== 'auto') parts.push(`质量 ${QUALITY_LABELS[settings.quality] || settings.quality}`)
  if (settings.resolution === '1K') parts.push('1K')
  parts.push(`${effectiveCount.value} 张`)
  if (settings.model) parts.push(settings.model)
  return parts.join(' · ')
})

const filteredConversations = computed(() => {
  const kw = searchKeyword.value.trim().toLowerCase()
  if (!kw) return conversations.value
  return conversations.value.filter(conv => (conv.title || '').toLowerCase().includes(kw))
})

const currentTitle = computed(() => {
  if (currentConversationId.value == null) return '新对话'
  const conv = conversations.value.find(item => item.id === currentConversationId.value)
  return conv?.title || '未命名会话'
})

function unwrap(res: any): any {
  if (res && typeof res === 'object' && 'code' in res) {
    if (res.code !== 200) throw new Error(res.msg || '请求失败')
    return res.data
  }
  return res
}

function errorText(error: any, fallback: string) {
  return error?.message || error?.msg || fallback
}

function ratioGlyphStyle(ratio: string) {
  const [w, h] = ratio.split(':').map(Number)
  if (!w || !h) return {}
  const max = 24
  if (w >= h) return {width: `${max}px`, height: `${Math.max(8, Math.round(max * h / w))}px`}
  return {height: `${max}px`, width: `${Math.max(8, Math.round(max * w / h))}px`}
}

function summarizeSettings(value: Record<string, any> | null | undefined) {
  if (!value) return ''
  const parts: string[] = []
  if (value.aspectRatio) parts.push(RATIO_LABELS[value.aspectRatio] || value.aspectRatio)
  if (value.background === 'transparent') parts.push('透明背景')
  if (value.quality && value.quality !== 'auto') parts.push(`质量 ${QUALITY_LABELS[value.quality] || value.quality}`)
  if (value.resolution === '1K') parts.push('1K')
  if (value.model) parts.push(String(value.model))
  if (value.count) parts.push(`${value.count} 张`)
  return parts.join(' · ')
}

function formatMsgTime(timestamp: number) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function formatConvTime(timestamp: number) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const now = new Date()
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  const sameDay = date.toDateString() === now.toDateString()
  if (sameDay) return `今天 ${hh}:${mm}`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${hh}:${mm}`
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  if (date.getFullYear() === now.getFullYear()) return `${month}-${day} ${hh}:${mm}`
  return `${date.getFullYear()}-${month}-${day}`
}

async function loadMeta() {
  try {
    const data = unwrap(await service.get('/api/draw/meta')) as DrawMeta
    meta.value = data
    const options = [data.model, 'image-2.6'].filter(Boolean) as string[]
    if (!settings.model || !options.includes(settings.model)) {
      settings.model = data.model || 'image-2.6'
    }
  } catch (error: any) {
    toast(errorText(error, '读取画图配置失败'))
  }
}

async function loadPoints() {
  try {
    points.value = unwrap(await service.get('/api/draw/points')) as PointsState
  } catch (error: any) {
    toast(errorText(error, '读取积分失败'))
  }
}

async function checkIn() {
  if (checkingIn.value || points.value.checkedInToday) return
  checkingIn.value = true
  try {
    const data = unwrap(await service.post('/api/draw/points/checkin'))
    points.value = {
      ...points.value,
      balance: data.balance,
      checkedInToday: true,
      lastCheckinAmount: data.amount,
      lastCheckinDate: data.date,
    }
    toast(`签到成功，获得 ${data.amount} 积分`, 'success', 2600)
  } catch (error: any) {
    toast(errorText(error, '签到失败'))
    loadPoints().catch(() => {})
  } finally {
    checkingIn.value = false
  }
}

async function loadConversations() {
  try {
    const list = unwrap(await service.get('/api/draw/conversations'))
    conversations.value = Array.isArray(list) ? list : []
  } catch (error: any) {
    toast(errorText(error, '加载对话列表失败'))
  }
}

async function loadMessages(id: number) {
  loadingMessages.value = true
  try {
    const list = unwrap(await service.get(`/api/draw/conversations/${id}/messages`))
    if (currentConversationId.value === id) {
      messages.value = Array.isArray(list) ? list : []
      scrollToBottom(true)
    }
  } catch (error: any) {
    toast(errorText(error, '加载消息失败'))
  } finally {
    loadingMessages.value = false
  }
}

async function selectConversation(id: number) {
  if (generating.value) {
    toast('正在绘制中，请稍候…', 'info')
    return
  }
  mobileSidebarOpen.value = false
  if (currentConversationId.value === id && messages.value.length > 0) return
  currentConversationId.value = id
  messages.value = []
  await loadMessages(id)
}

function newConversation() {
  if (generating.value) {
    toast('正在绘制中，请稍候…', 'info')
    return
  }
  mobileSidebarOpen.value = false
  currentConversationId.value = null
  messages.value = []
  prompt.value = ''
  attachments.value = []
  nextTick(() => textareaEl.value?.focus())
}

function openRename(conv: Conversation) {
  renameTarget.value = conv
  renameTitle.value = conv.title || ''
}

async function confirmRename() {
  const target = renameTarget.value
  const title = renameTitle.value.trim()
  if (!target || !title) return
  try {
    unwrap(await service.put(`/api/draw/conversations/${target.id}`, {title}))
    target.title = title
    renameTarget.value = null
    toast('已重命名', 'success')
  } catch (error: any) {
    toast(errorText(error, '重命名失败'))
  }
}

function askDeleteCurrent() {
  const conv = conversations.value.find(item => item.id === currentConversationId.value)
  if (conv) askDelete(conv)
}

function askDelete(conv: Conversation) {
  deleteTarget.value = conv
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target) return
  try {
    unwrap(await service.delete(`/api/draw/conversations/${target.id}`))
    deleteTarget.value = null
    const wasCurrent = currentConversationId.value === target.id
    await loadConversations()
    if (wasCurrent) {
      currentConversationId.value = null
      messages.value = []
      if (conversations.value.length > 0) {
        await selectConversation(conversations.value[0].id)
      }
    }
    toast('对话已删除', 'success')
  } catch (error: any) {
    toast(errorText(error, '删除失败'))
  }
}

function triggerUpload() {
  fileInputEl.value?.click()
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const files = input.files ? Array.from(input.files) : []
  for (const file of files) {
    if (attachments.value.length >= MAX_REF_IMAGES) {
      toast(`参考图最多 ${MAX_REF_IMAGES} 张`, 'warning')
      break
    }
    if (!file.type.startsWith('image/')) {
      toast('仅支持上传图片文件', 'warning')
      continue
    }
    if (file.size > MAX_REF_BYTES) {
      toast('单张参考图不能超过 5MB', 'warning')
      continue
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (attachments.value.length >= MAX_REF_IMAGES) return
      attachments.value.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        mimeType: file.type,
        dataUrl: reader.result as string,
      })
    }
    reader.readAsDataURL(file)
  }
  input.value = ''
}

function removeAttachment(id: string) {
  const idx = attachments.value.findIndex(item => item.id === id)
  if (idx > -1) attachments.value.splice(idx, 1)
}

function useQuickPrompt(text: string) {
  prompt.value = text
  textareaEl.value?.focus()
}

function copyText(text: string) {
  if (!text) return
  navigator.clipboard.writeText(text).then(() => toast('已复制', 'success')).catch(() => toast('复制失败', 'warning'))
}

function openLightbox(image: DrawImage) {
  if (image.expired) return
  lightbox.value = image
}

function scrollToBottom(force = false) {
  nextTick(() => {
    const el = messagesEl.value
    if (!el) return
    if (force || atBottom.value) {
      el.scrollTop = el.scrollHeight
      atBottom.value = true
    }
  })
}

function onMessagesScroll() {
  const el = messagesEl.value
  if (!el) return
  atBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 48
}

function selectCount(n: number) {
  settings.customCount = false
  settings.count = n
}

function selectCustomCount() {
  settings.customCount = true
  const current = Number(settings.count)
  if (!Number.isFinite(current) || current < 1) settings.count = 1
  if (settings.count > MAX_COUNT) settings.count = MAX_COUNT
}

async function sendPrompt() {
  if (generating.value) return
  const text = prompt.value.trim()
  if (!text) {
    toast('请先描述你想画的内容', 'warning')
    return
  }
  if (!meta.value?.imageConfigured) {
    toast('生图服务未配置，请联系管理员', 'error', 3000)
    return
  }
  const count = effectiveCount.value
  const cost = costPreview.value
  if (points.value.balance < cost) {
    toast(`积分不足，本次需要 ${cost} 积分；每日签到可领取 30~60 积分`, 'warning', 3200)
    return
  }

  const sentAttachments = attachments.value.slice()
  const optimistic: DrawMessage = {
    id: `local-${Date.now()}`,
    role: 'user',
    content: text,
    createTime: Date.now(),
    images: sentAttachments.map(item => ({
      id: 0,
      url: item.dataUrl,
      name: item.name,
      expireAt: 0,
      expired: false,
    })),
  }
  messages.value.push(optimistic)
  prompt.value = ''
  attachments.value = []
  generating.value = true
  pendingCount.value = count
  scrollToBottom(true)

  try {
    const payload = {
      conversationId: currentConversationId.value,
      prompt: text,
      images: sentAttachments.map(item => ({name: item.name, mimeType: item.mimeType, base64: item.dataUrl})),
      settings: {
        count,
        aspectRatio: settings.aspectRatio,
        background: settings.background,
        proxyPool: settings.proxyPool,
        model: settings.model || meta.value?.model,
        animated: settings.animated,
        resolution: settings.resolution,
        quality: settings.quality,
      },
    }
    const res = await service.post('/api/draw/generate', payload, {timeout: 6 * 60 * 1000})
    const data = unwrap(res)
    points.value = {...points.value, balance: data.balance}
    currentConversationId.value = data.conversationId
    await loadConversations()
    await loadMessages(data.conversationId)
    scrollToBottom(true)
  } catch (error: any) {
    // 失败时撤销乐观消息并还原输入，方便调整后重试
    const idx = messages.value.findIndex(item => item.id === optimistic.id)
    if (idx > -1) messages.value.splice(idx, 1)
    prompt.value = text
    attachments.value = sentAttachments
    toast(errorText(error, '生图失败，请稍后重试'), 'error', 3600)
    loadPoints().catch(() => {})
  } finally {
    generating.value = false
    pendingCount.value = 0
  }
}

onMounted(async () => {
  await Promise.all([loadMeta(), loadPoints()])
  await loadConversations()
  if (conversations.value.length > 0) {
    await selectConversation(conversations.value[0].id)
  }
})
</script>
