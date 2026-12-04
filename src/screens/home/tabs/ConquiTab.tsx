import { useState, useEffect, useMemo, useRef } from 'react';
import { Icon } from '../../../components/Icon';
import { Button } from '../../../components/Button';
import { buildAllAreas } from '../../../data/areas';
import { uploadSupportAttachment } from '../../../lib/media';
import { useChatStreamScroll, useSheetExit } from '../../../lib/motion';
import { startSpanishSpeechDictation, type SpeechSessionHandle } from '../../../lib/speech';
import {
  createSupportTicketInDb,
  loadOrCreateConquiChat,
  sendMessageToConqui,
} from '../../../services/conquo-data';
import type {
  ActivityLog,
  AreaSlug,
  Challenge,
  ConquiMessage,
  ConquoTask,
  Objective,
  UserCategory,
  UserGamification,
} from '../../../types/conquo';

interface ConquiTabProps {
  userId: string;
  authId?: string;
  firstName: string;
  objectives?: Objective[];
  challenges?: Challenge[];
  activityLogs?: ActivityLog[];
  tasks?: ConquoTask[];
  todayDateStr?: string;
  customCategories?: UserCategory[];
  gamification?: UserGamification;
  recentDiarySummary?: string;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  initialSupportMode?: boolean;
  onStartAreaObjective?: (area: AreaSlug, initialStatement?: string) => void;
  onOpenFutureSelf?: () => void;
  futureSelfBadge?: string;
  onClose: () => void;
}

const TOPIC_OPTIONS = [
  { id: 'hoy', label: '¿Qué me toca hoy?', prompt: '¿Qué me toca hoy?' },
  {
    id: 'revision',
    label: 'Revisión semanal (previsto vs. real)',
    prompt:
      'Hacé mi revisión semanal comparando lo previsto con lo realizado por métrica y sugerime qué mantener o ajustar sin cambiar automáticamente mi plan.',
  },
  { id: 'desafios', label: '¿Qué desafíos tengo?', prompt: '¿Qué desafíos tengo?' },
];

export function ConquiTab({
  userId,
  authId,
  firstName,
  objectives = [],
  challenges = [],
  activityLogs = [],
  tasks = [],
  todayDateStr,
  customCategories = [],
  gamification,
  recentDiarySummary,
  initialPrompt,
  onConsumeInitialPrompt,
  initialSupportMode = false,
  onStartAreaObjective,
  onOpenFutureSelf,
  futureSelfBadge,
  onClose,
}: ConquiTabProps) {
  const { backdropRef, requestClose } = useSheetExit(onClose);
  const allAreas = useMemo(() => buildAllAreas(customCategories), [customCategories]);
  const [conversationId, setConversationId] = useState<string>('');
  const [messages, setMessages] = useState<ConquiMessage[]>([]);
  const messagesRef = useRef<ConquiMessage[]>([]);
  messagesRef.current = messages;
  const [inputText, setInputText] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);

  // Voice dictation (home-inicio-scroll.png)
  const [listening, setListening] = useState<boolean>(false);
  const recRef = useRef<SpeechSessionHandle | null>(null);
  const autoSentPromptRef = useRef<string | null>(null);

  // Figma Flow 18: SOPORTE view when clicking 🎧 AYUDA (flow_18_s4.png) or Mi Perfil -> Ayuda y Comentarios
  const [showSupportForm, setShowSupportForm] = useState<boolean>(initialSupportMode);
  const [supportSubject, setSupportSubject] = useState<string>('');
  const [supportSubjectInvalid, setSupportSubjectInvalid] = useState<boolean>(false);
  const [supportMessage, setSupportMessage] = useState<string>('');
  const [supportMessageInvalid, setSupportMessageInvalid] = useState<boolean>(false);
  const [supportFile, setSupportFile] = useState<File | null>(null);
  const [supportFileName, setSupportFileName] = useState<string>('');
  const [submittingSupport, setSubmittingSupport] = useState<boolean>(false);
  const [supportSent, setSupportSent] = useState<boolean>(false);
  const supportSubjectRef = useRef<HTMLSelectElement>(null);
  const supportMessageRef = useRef<HTMLTextAreaElement>(null);
  const supportFileRef = useRef<HTMLInputElement>(null);

  const chatStreamRef = useChatStreamScroll({
    hasContent: messages.length > 0 || sending,
    keepAtTop: messages.length <= 1 && !sending,
    depKey: `${conversationId}:${messages.length}:${sending ? 1 : 0}:${showSupportForm ? 1 : 0}`,
  });

  useEffect(() => {
    let active = true;
    loadOrCreateConquiChat(userId, firstName).then(res => {
      if (!active) return;
      setConversationId(res.conversationId);
      setMessages(res.messages);
    });
    return () => {
      active = false;
      recRef.current?.stop();
    };
  }, [userId, firstName]);

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? inputText).trim();
    if (!text || !conversationId || sending) return;

    recRef.current?.stop();
    setListening(false);
    setInputText('');
    setSending(true);

    const priorHistory = messagesRef.current;
    const optimisticUser: ConquiMessage = {
      id: `temp-${Date.now()}`,
      conversation_id: conversationId,
      user_id: userId,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages(prev => [...prev, optimisticUser]);

    const { userMsg, assistantMsg } = await sendMessageToConqui({
      userId,
      firstName,
      conversationId,
      text,
      history: priorHistory,
      objectives,
      challenges,
      activityLogs,
      tasks,
      customCategories,
      todayDateStr,
      gamification,
      recentDiarySummary,
    });

    setMessages(prev => {
      const withoutTemp = prev.filter(m => m.id !== optimisticUser.id);
      return [
        ...withoutTemp,
        ...(userMsg ? [userMsg] : [optimisticUser]),
        ...(assistantMsg ? [assistantMsg] : []),
      ];
    });
    setSending(false);
  };

  // Auto-send initialPrompt (e.g. from "Conversar sobre esta nota con Conqui") once conversation is ready
  useEffect(() => {
    if (!initialPrompt || !conversationId || showSupportForm) return;
    if (autoSentPromptRef.current === initialPrompt) return;
    autoSentPromptRef.current = initialPrompt;
    onConsumeInitialPrompt?.();
    void handleSend(initialPrompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, conversationId, showSupportForm]);

  const handleToggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const session = startSpanishSpeechDictation({
      onTranscript: txt => setInputText(prev => (prev ? `${prev} ${txt}` : txt)),
      onEnd: () => setListening(false),
    });
    if (session) {
      recRef.current = session;
      setListening(true);
    }
  };

  const formatMsgTime = (iso?: string) => {
    const d = iso ? new Date(iso) : new Date();
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const resolveChatIdeaForObjective = (): string | undefined => {
    if (inputText.trim().length >= 6) return inputText.trim();
    const lastUserMsg = [...messages].reverse().find(m => m.role === 'user');
    return lastUserMsg?.content?.trim();
  };

  // SOPORTE FORM VIEW (Figma Flow 18: flow_18_s4.png)
  if (showSupportForm) {
    return (
      <div className="obj-sheet-backdrop" ref={backdropRef}>
        <div className="obj-sheet conqui-chat-sheet">
          <div className="obj-sheet__handle">
            <div className="obj-sheet__handle-pill" />
          </div>

          <div className="obj-sheet__topbar">
            <button
              type="button"
              className="obj-sheet__nav-btn"
              onClick={() => {
                if (initialSupportMode) {
                  requestClose();
                  return;
                }
                setShowSupportForm(false);
                setSupportSent(false);
              }}
              aria-label={initialSupportMode ? 'Volver a Mi Perfil' : 'Volver a Conqui'}
            >
              <Icon name="arrow-left" size={22} />
            </button>

            <button
              type="button"
              className="obj-sheet__close-btn"
              onClick={requestClose}
              aria-label="Cerrar"
            >
              <Icon name="close" size={15} />
            </button>
          </div>

          <div key="support-body" className="obj-sheet__body conquo-step-forward">
            <h2 id="support-form-heading" className="obj-sheet__serif-heading">
              Completá el formulario<br />
              <strong>y comunicate con nosotros.</strong>
            </h2>

            <div className="fig-lime-pill-brush">
              <svg viewBox="0 0 160 38" fill="none" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d="M8 9C34 4 128 4 152 9C157 12 156 25 149 32C141 36 108 35 80 35C44 35 16 36 10 30C4 25 3 12 8 9Z"
                  fill="#D1FF74"
                />
              </svg>
              <span>SOPORTE</span>
            </div>

            {supportSent ? (
              <div className="fig-support-sent" role="status">
                <p>¡Recibimos tu mensaje! Quedó registrado en tu cuenta y te responderemos a la brevedad.</p>
                <Button
                  onClick={() => {
                    setSupportSent(false);
                    if (initialSupportMode) {
                      requestClose();
                    } else {
                      setShowSupportForm(false);
                    }
                  }}
                >
                  {initialSupportMode ? 'Volver a Mi Perfil' : 'Volver al chat con Conqui'}
                </Button>
              </div>
            ) : (
              <form
                className="fig-support-form"
                aria-labelledby="support-form-heading"
                noValidate
                onSubmit={async e => {
                  e.preventDefault();
                  if (!supportSubject) {
                    setSupportSubjectInvalid(true);
                    supportSubjectRef.current?.focus();
                    return;
                  }
                  if (!supportMessage.trim()) {
                    setSupportMessageInvalid(true);
                    supportMessageRef.current?.focus();
                    return;
                  }
                  if (submittingSupport) return;
                  setSubmittingSupport(true);

                  let uploadedUrl: string | null = null;
                  if (supportFile) {
                    const up = await uploadSupportAttachment(authId, supportFile);
                    uploadedUrl = up.attachmentUrl;
                  }

                  const ticket = await createSupportTicketInDb(userId, {
                    subject: supportSubject,
                    message: supportMessage,
                    attachment_name: supportFileName || null,
                    attachment_url: uploadedUrl,
                  });
                  setSubmittingSupport(false);
                  if (ticket) {
                    setSupportSubject('');
                    setSupportMessage('');
                    setSupportFile(null);
                    setSupportFileName('');
                    setSupportSent(true);
                  }
                }}
              >
                <div className="fig-support-field">
                  <label htmlFor="support-subject-select">Asunto / Tipo de consulta *</label>
                  <select
                    ref={supportSubjectRef}
                    id="support-subject-select"
                    name="subject"
                    required
                    value={supportSubject}
                    aria-invalid={supportSubjectInvalid ? 'true' : 'false'}
                    aria-describedby={supportSubjectInvalid ? 'support-subject-error' : undefined}
                    onBlur={e => {
                      if (!e.currentTarget.value) setSupportSubjectInvalid(true);
                    }}
                    onChange={e => {
                      setSupportSubject(e.target.value);
                      setSupportSubjectInvalid(!e.target.value);
                    }}
                  >
                    <option value="" disabled>
                      Seleccioná una opción
                    </option>
                    <option value="objetivos">Duda sobre mis objetivos o desafíos</option>
                    <option value="cuenta">Mi cuenta y perfil</option>
                    <option value="sugerencia">Sugerencia de mejora</option>
                    <option value="error">Reportar un problema técnico</option>
                  </select>
                  {supportSubjectInvalid && (
                    <span id="support-subject-error" className="fig-support-error">
                      Seleccioná un asunto para continuar.
                    </span>
                  )}
                </div>

                <div className="fig-support-field">
                  <label htmlFor="support-message-input">Mensaje *</label>
                  <textarea
                    ref={supportMessageRef}
                    id="support-message-input"
                    name="message"
                    required
                    rows={4}
                    placeholder="Contame acá en detalle qué pasó o qué tenés en mente... Te leemos."
                    value={supportMessage}
                    aria-invalid={supportMessageInvalid ? 'true' : 'false'}
                    aria-describedby={supportMessageInvalid ? 'support-message-error' : undefined}
                    onBlur={e => {
                      if (!e.currentTarget.value.trim()) setSupportMessageInvalid(true);
                    }}
                    onChange={e => {
                      setSupportMessage(e.target.value);
                      if (e.target.value.trim()) setSupportMessageInvalid(false);
                    }}
                  />
                  {supportMessageInvalid && (
                    <span id="support-message-error" className="fig-support-error">
                      Escribí tu mensaje para poder enviarlo.
                    </span>
                  )}
                </div>

                <div className="fig-support-field">
                  <label htmlFor="support-file-input">Adjuntar captura</label>
                  <button
                    type="button"
                    className="fig-support-upload-btn"
                    onClick={() => supportFileRef.current?.click()}
                  >
                    {supportFileName ? `📎 ${supportFileName}` : 'Cargar archivo'}
                  </button>
                  <input
                    ref={supportFileRef}
                    id="support-file-input"
                    name="attachment"
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={e => {
                      const f = e.target.files?.[0] || null;
                      setSupportFile(f);
                      setSupportFileName(f?.name || '');
                    }}
                  />
                </div>

                <Button type="submit" disabled={submittingSupport}>
                  {submittingSupport ? 'Enviando...' : 'Enviar'}
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // MAIN CONQUI CHAT VIEW (Figma home-inicio-scroll.png & flow_17_s2.png)
  return (
    <div className="obj-sheet-backdrop" ref={backdropRef}>
      <div className="obj-sheet conqui-chat-sheet">
        <div className="obj-sheet__handle">
          <div className="obj-sheet__handle-pill" />
        </div>

        <div className="obj-sheet__topbar">
          <span className="conqui-dots" aria-hidden="true">
            <Icon name="dots" size={22} />
          </span>

          <button
            type="button"
            className="obj-sheet__help-pill"
            onClick={() => setShowSupportForm(true)}
          >
            <Icon name="headphones" size={14} />
            <span>AYUDA</span>
          </button>

          <button
            type="button"
            className="obj-sheet__close-btn"
            onClick={requestClose}
            aria-label="Cerrar Conqui"
          >
            <Icon name="close" size={15} />
          </button>
        </div>

        <div key="conqui-chat-body" className="obj-sheet__body obj-sheet__body--chat">
          <div ref={chatStreamRef} className="obj-chat-stream">
            <div className="obj-conqui-hero">
              <div className="obj-conqui-mascot-cloud">
                <span className="obj-conqui-symbols" aria-hidden="true">
                  <span>!</span>
                  <span>#</span>
                  <span>?</span>
                  <span>@</span>
                  <span>*</span>
                </span>
                <div className="obj-conqui-mascot">
                  <div className="obj-conqui-mascot__eye" />
                </div>
                <span className="obj-conqui-dots" aria-hidden="true">• • •</span>
              </div>

              <h2 className="obj-sheet__serif-heading">
                ¡Hola! {firstName},<br />
                <strong>¿Cómo estás?</strong>
              </h2>

              {onStartAreaObjective && (
                <div className="conqui-agent-row">
                  {allAreas.map(areaItem => (
                    <button
                      key={areaItem.id}
                      type="button"
                      className="obj-statement-ai-btn"
                      onClick={() =>
                        onStartAreaObjective(areaItem.id, resolveChatIdeaForObjective())
                      }
                    >
                      <Icon name={areaItem.icon || 'sparkle-star'} size={14} /> {areaItem.name}
                    </button>
                  ))}
                </div>
              )}

              {onOpenFutureSelf && (
                <button
                  type="button"
                  id="btn-conqui-open-future-self"
                  className="conqui-future-self-card"
                  onClick={onOpenFutureSelf}
                >
                  <span className="conqui-future-self-card__orb" aria-hidden="true">
                    <Icon name="sparkle-star" size={18} color="#D1FF74" />
                  </span>
                  <span className="conqui-future-self-card__body">
                    <span className="conqui-future-self-card__eyebrow">
                      Ritual Stanford · {futureSelfBadge || '1 encuentro incluido'}
                    </span>
                    <span className="conqui-future-self-card__title">
                      Hablá con tu Yo de +10 Años
                    </span>
                    <span className="conqui-future-self-card__sub">
                      Espejo temporal, diálogo con memoria real y Carta a Hoy
                    </span>
                  </span>
                  <Icon name="arrow-right" size={18} />
                </button>
              )}
            </div>

            {messages.map((msg, idx) => (
              <div key={msg.id} className="fig-conqui-turn-group">
                <div
                  className={`obj-chat-msg ${
                    msg.role === 'assistant' ? 'obj-chat-msg--ai' : 'obj-chat-msg--user'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="obj-chat-msg__avatar-wrap">
                      <div className="obj-chat-msg__avatar">
                        <div className="obj-chat-msg__avatar-eye" />
                      </div>
                      <span className="obj-chat-msg__avatar-base" />
                    </div>
                  )}

                  <div
                    className={`obj-chat-bubble ${
                      msg.role === 'assistant' ? 'obj-chat-bubble--ai' : 'obj-chat-bubble--user'
                    }`}
                  >
                    {msg.role === 'assistant' && (
                      <div className="obj-chat-bubble__header">
                        <span>Conqui IA</span>
                      </div>
                    )}
                    <div
                      className={
                        msg.role === 'assistant'
                          ? 'obj-chat-bubble__body'
                          : 'obj-chat-bubble__user-text'
                      }
                    >
                      <div className="obj-chat-bubble__ai-text">{msg.content}</div>
                      <span className="obj-chat-bubble__time">
                        {formatMsgTime(msg.created_at)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Interactive Topic Selector Card right after initial greeting (Figma flow_17_s2.png) */}
                {idx === 0 && messages.length === 1 && (
                  <div className="obj-chat-msg obj-chat-msg--ai">
                    <div className="obj-chat-msg__avatar-wrap">
                      <div className="obj-chat-msg__avatar">
                        <div className="obj-chat-msg__avatar-eye" />
                      </div>
                      <span className="obj-chat-msg__avatar-base" />
                    </div>

                    <div className="obj-chat-bubble obj-chat-bubble--ai fig-topic-bubble">
                      <div className="obj-chat-bubble__header">
                        <span>Conqui IA</span>
                      </div>
                      <div className="obj-chat-bubble__body">
                        <strong className="fig-topic-bubble__prompt">
                          ¿De qué querés que hablemos hoy? 👇
                        </strong>
                        <div className="fig-topic-radio-list">
                          {TOPIC_OPTIONS.map(opt => (
                            <button
                              key={opt.id}
                              type="button"
                              className="fig-topic-radio-row"
                              onClick={() => {
                                setSelectedTopicId(opt.id);
                                handleSend(opt.prompt);
                              }}
                            >
                              <span>{opt.label}</span>
                              <span
                                className={`fig-radio-dot ${
                                  selectedTopicId === opt.id ? 'checked' : ''
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                        <span className="obj-chat-bubble__time">
                          {formatMsgTime(msg.created_at)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="obj-chat-msg obj-chat-msg--ai">
                <div className="obj-chat-msg__avatar-wrap">
                  <div className="obj-chat-msg__avatar">
                    <div className="obj-chat-msg__avatar-eye" />
                  </div>
                  <span className="obj-chat-msg__avatar-base" />
                </div>
                <div className="obj-chat-bubble obj-chat-bubble--ai">
                  <div className="obj-chat-bubble__header">
                    <span>Conqui IA</span>
                  </div>
                  <div className="obj-chat-bubble__body">
                    <span className="obj-typing-dots">• • •</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {!sending && (
            <div className="obj-inline-suggestions" aria-label="Consultas rápidas a Conqui">
              <button
                type="button"
                id="btn-conqui-quick-today"
                className="obj-inline-chip"
                disabled={!conversationId}
                onClick={() => void handleSend('¿Qué me toca hoy?')}
              >
                📅 ¿Qué me toca hoy?
              </button>
              {onOpenFutureSelf && (
                <button
                  type="button"
                  id="btn-conqui-quick-future-self"
                  className="obj-inline-chip"
                  onClick={onOpenFutureSelf}
                >
                  ⏳ Tu Yo +10 años
                </button>
              )}
              <button
                type="button"
                id="btn-conqui-quick-review"
                className="obj-inline-chip"
                disabled={!conversationId}
                onClick={() =>
                  void handleSend(
                    'Hacé mi revisión semanal comparando lo previsto con lo realizado y sugerime qué mantener o ajustar sin cambiar automáticamente mi plan.'
                  )
                }
              >
                📊 Revisión semanal
              </button>
              <button
                type="button"
                id="btn-conqui-quick-challenges"
                className="obj-inline-chip"
                disabled={!conversationId}
                onClick={() => void handleSend('¿Qué desafíos tengo?')}
              >
                🎯 ¿Qué desafíos tengo?
              </button>
            </div>
          )}

          <div className="obj-chat-footer">
            <form
              className="obj-chat-input-bar"
              onSubmit={e => {
                e.preventDefault();
                handleSend();
              }}
            >
              <button
                type="button"
                className={`obj-chat-mic-btn ${listening ? 'obj-chat-mic-btn--active' : ''}`}
                onClick={handleToggleMic}
                aria-label={listening ? 'Detener dictado' : 'Dictar mensaje'}
              >
                <Icon name="mic" size={18} />
              </button>

              <label htmlFor="input-conqui-chat" className="sr-only">
                Escribile a Conqui
              </label>
              <input
                type="text"
                placeholder={listening ? 'Escuchando...' : 'Escribile a Conqui...'}
                value={inputText}
                onChange={e => setInputText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    handleSend();
                  }
                }}
                disabled={sending}
                id="input-conqui-chat"
              />
              <button
                type="submit"
                className="obj-chat-send-btn"
                disabled={!inputText.trim() || sending}
                aria-label="Enviar mensaje"
              >
                <Icon name="send" size={18} />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
