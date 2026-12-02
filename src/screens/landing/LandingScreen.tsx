import { useState } from 'react';
import { ConquoLogo, ConquoSymbol } from '../../components/ConquoLogo';
import {
  DoodleArrow,
  DoodleBurst,
  DoodleFrame,
  DoodleScribble,
  DoodleUnderline,
} from '../../components/ConquoDoodles';
import { InstallAppCta } from '../../components/InstallAppBanner';
import {
  GAMIFICATION_LEVELS,
  SUBSCRIPTION_BENEFITS,
  SUBSCRIPTION_PLANS,
} from '../../types/conquo';
import './LandingScreen.css';

interface LandingScreenProps {
  onRegister: () => void;
  onLogin: () => void;
}

interface TestimonialItem {
  id: string;
  name: string;
  role: string;
  area: string;
  areaTone: 'lime' | 'violet' | 'coral' | 'amber' | 'sky';
  initials: string;
  avatarBg: string;
  quote: string;
}

/** Línea 1: Exactamente 10 testimonios únicos (movimiento continuo hacia la izquierda) */
export const TESTIMONIALS_ROW_1: TestimonialItem[] = [
  {
    id: 'r1-1',
    name: 'Valentina Gómez',
    role: 'Diseñadora UX · Buenos Aires',
    area: 'Bienestar',
    areaTone: 'lime',
    initials: 'VG',
    avatarBg: '#9664F4',
    quote:
      'Siempre abandonaba el gimnasio a la segunda semana. Conqui me armó bloques de 25 minutos Lun-Mié-Vie y llevo 6 semanas seguidas sin fallar.',
  },
  {
    id: 'r1-2',
    name: 'Martín Pereyra',
    role: 'Ingeniero de Software · Córdoba',
    area: 'Finanzas',
    areaTone: 'coral',
    initials: 'MP',
    avatarBg: '#FF786C',
    quote:
      'Las 5 preguntas de Conqui IA aterrizaron mi meta de ahorro en hábitos semanales concretos. Por primera vez veo avanzar el anillo de Finanzas.',
  },
  {
    id: 'r1-3',
    name: 'Camila Rojas',
    role: 'Psicóloga · Montevideo',
    area: 'Relaciones',
    areaTone: 'amber',
    initials: 'CR',
    avatarBg: '#FFAE5C',
    quote:
      'Me encantó que en Relaciones propone gestos humanos reales y charlas sin pantallas, nada robótico. Mejoró muchísimo mi presencia en casa.',
  },
  {
    id: 'r1-4',
    name: 'Lucas Fernández',
    role: 'Product Manager · Madrid',
    area: '+ Carrera',
    areaTone: 'sky',
    initials: 'LF',
    avatarBg: '#3598FF',
    quote:
      'Con el botón + creé mi propia categoría "Carrera" con subtemas de Liderazgo e Inglés. Tener todo en un solo sistema me ordenó la cabeza.',
  },
  {
    id: 'r1-5',
    name: 'Sofía Mendizábal',
    role: 'Arquitecta · Santiago',
    area: 'Mi Diario',
    areaTone: 'violet',
    initials: 'SM',
    avatarBg: '#863BFF',
    quote:
      'Las Notas Flash por voz desde Inicio son adictivas. Cuando tengo mil ideas antes de dormir, toco el micrófono 15 segundos y duermo en paz.',
  },
  {
    id: 'r1-6',
    name: 'Tomás Quiroga',
    role: 'Emprendedor · Medellín',
    area: '+ Proyectos',
    areaTone: 'lime',
    initials: 'TQ',
    avatarBg: '#08B84F',
    quote:
      'Poder pausar un objetivo por fechas cuando viajo sin perder todo mi historial ni sentir culpa es algo que ninguna otra app de hábitos entiende.',
  },
  {
    id: 'r1-7',
    name: 'Julieta Paz',
    role: 'Médica Residente · Rosario',
    area: 'Bienestar',
    areaTone: 'lime',
    initials: 'JP',
    avatarBg: '#9664F4',
    quote:
      'Con guardias rotativas necesitaba flexibilidad real. Editar días y horarios de mis actividades toma dos toques y se adapta a mi semana.',
  },
  {
    id: 'r1-8',
    name: 'Nicolás Cabrera',
    role: 'Consultor · Ciudad de México',
    area: 'Finanzas',
    areaTone: 'coral',
    initials: 'NC',
    avatarBg: '#FF786C',
    quote:
      'Exporté mis desafíos en .ics directo a Google Calendar. Cada viernes a las 9:00 tengo mi revisión financiera consciente lista.',
  },
  {
    id: 'r1-9',
    name: 'Florencia Silva',
    role: 'Ilustradora · Lima',
    area: '+ Creatividad',
    areaTone: 'violet',
    initials: 'FS',
    avatarBg: '#863BFF',
    quote:
      'Subir de Despertar a Constructor viendo las ilustraciones pintadas a mano te da una alegría genuina. El diseño te invita a volver todos los días.',
  },
  {
    id: 'r1-10',
    name: 'Diego Santoro',
    role: 'Director Comercial · Bogotá',
    area: 'Relaciones',
    areaTone: 'amber',
    initials: 'DS',
    avatarBg: '#FFAE5C',
    quote:
      'Entré con mi cuenta de Gmail en 5 segundos y en menos de 3 minutos ya tenía mi primer desafío activo con plan para las 4 semanas.',
  },
];

/** Línea 2: Exactamente 10 testimonios únicos adicionales (movimiento continuo hacia la derecha) */
export const TESTIMONIALS_ROW_2: TestimonialItem[] = [
  {
    id: 'r2-1',
    name: 'Carolina Vega',
    role: 'Nutricionista · Mendoza',
    area: 'Bienestar',
    areaTone: 'lime',
    initials: 'CV',
    avatarBg: '#08B84F',
    quote:
      'Conqui detectó que yo ya tenía dos desafíos activos y me sugirió un hábito liviano de 15 minutos para no saturarme. Parecía hablar con un coach real.',
  },
  {
    id: 'r2-2',
    name: 'Andrés Molina',
    role: 'Abogado · Barcelona',
    area: '+ Estudios',
    areaTone: 'sky',
    initials: 'AM',
    avatarBg: '#3598FF',
    quote:
      'Agregué la categoría "Posgrado" con el botón + y organicé mis lecturas semanales. Pasé de procrastinar todo el mes a leer 4 veces por semana.',
  },
  {
    id: 'r2-3',
    name: 'Paula Echeverría',
    role: 'Fotógrafa · Quito',
    area: 'Mi Diario',
    areaTone: 'violet',
    initials: 'PE',
    avatarBg: '#9664F4',
    quote:
      'Elegir cómo me siento hoy y después tocar "Conversar sobre esta nota con Conqui" me ayudó a destrabar un bloqueo creativo enorme.',
  },
  {
    id: 'r2-4',
    name: 'Federico Luna',
    role: 'Analista de Datos · Buenos Aires',
    area: 'Finanzas',
    areaTone: 'coral',
    initials: 'FL',
    avatarBg: '#FF786C',
    quote:
      'Como ya usaba Finaply, entré con mi mismo usuario y mantuve mis finanzas de un lado y mis hábitos financieros conscientes en Conquo. Impecable.',
  },
  {
    id: 'r2-5',
    name: 'Agustina Morales',
    role: 'Profesora · Valparaíso',
    area: 'Relaciones',
    areaTone: 'amber',
    initials: 'AM',
    avatarBg: '#FFAE5C',
    quote:
      'Me propuse recuperar el contacto con mis amigas de toda la vida. El recordatorio semanal de Conquo nos devolvió nuestros cafés de los jueves.',
  },
  {
    id: 'r2-6',
    name: 'Sebastián Ríos',
    role: 'Músico & Productor · Monterrey',
    area: '+ Música',
    areaTone: 'violet',
    initials: 'SR',
    avatarBg: '#863BFF',
    quote:
      'La instalé en el inicio de mi iPhone desde el botón de la web y corre a pantalla completa rapidísimo. Es mi ritual de cada mañana con el café.',
  },
  {
    id: 'r2-7',
    name: 'Mariana Duarte',
    role: 'Contadora · Asunción',
    area: 'Bienestar',
    areaTone: 'lime',
    initials: 'MD',
    avatarBg: '#08B84F',
    quote:
      'Los recursos semanales dentro de cada desafío son oro puro: cortos, accionables y pensados exactamente para el objetivo que escribiste.',
  },
  {
    id: 'r2-8',
    name: 'Gonzalo Ibarra',
    role: 'Founder · Miami',
    area: '+ Liderazgo',
    areaTone: 'sky',
    initials: 'GI',
    avatarBg: '#3598FF',
    quote:
      'Cuando completás un desafío de 4 semanas (+200 XP), el botón "Evolucionar objetivo con Conqui" te lleva al siguiente nivel sin empezar de cero.',
  },
  {
    id: 'r2-9',
    name: 'Rocío Benítez',
    role: 'Comunicadora · Sevilla',
    area: 'Mi Diario',
    areaTone: 'coral',
    initials: 'RB',
    avatarBg: '#FF786C',
    quote:
      'El filtro de notas por emociones, etiquetas y categorías personalizadas hace súper fácil mirar hacia atrás y ver cuánto creciste en un mes.',
  },
  {
    id: 'r2-10',
    name: 'Matías Herrera',
    role: 'Kinesiólogo · La Plata',
    area: 'Nivel Maestro',
    areaTone: 'lime',
    initials: 'MH',
    avatarBg: '#9664F4',
    quote:
      'Llegué a 45.000 XP y desbloqueé el nivel Maestro. Nunca pensé que una app de objetivos pudiera combinar tanta calidez visual con tanta claridad.',
  },
];

interface AreaShowcaseDef {
  id: string;
  name: string;
  color: string;
  tag: string;
  objective: string;
  challenge: string;
  habit: string;
  days: number[];
  xp: string;
}

const AREA_SHOWCASE: AreaShowcaseDef[] = [
  {
    id: 'bienestar',
    name: 'Bienestar',
    color: '#3D9AFF',
    tag: 'Salud física y descanso',
    objective: 'Recuperar mi energía diaria entrenando sin exigirme extremos imposibles.',
    challenge: 'Movimiento consciente 3x por semana (4 sem)',
    habit: '25 min de movilidad y fuerza funcional al empezar el día',
    days: [1, 3, 5],
    xp: '+150 XP / sem',
  },
  {
    id: 'relaciones',
    name: 'Relaciones',
    color: '#FFB273',
    tag: 'Pareja, familia y amistades',
    objective: 'Cultivar conversaciones profundas y tiempo de calidad sin pantallas.',
    challenge: 'Vínculos presentes cada semana (4 sem)',
    habit: 'Cena o caminata sin celular + pregunta genuina de conexión',
    days: [2, 6],
    xp: '+100 XP / sem',
  },
  {
    id: 'finanzas',
    name: 'Finanzas',
    color: '#FF7973',
    tag: 'Ahorro e inversión consciente',
    objective: 'Construir mi fondo de tranquilidad separando ahorro antes de gastar.',
    challenge: 'Ritual financiero de 15 min (4 sem)',
    habit: 'Revisión semanal de gastos conscientes + separación automática',
    days: [5],
    xp: '+100 XP / sem',
  },
  {
    id: 'carrera',
    name: '+ Carrera',
    color: '#73BEFF',
    tag: 'Categoría creada por vos (+)',
    objective: 'Avanzar en mi proyecto profesional propio sin descuidar mi equilibrio.',
    challenge: 'Bloques profundos de creación (4 sem)',
    habit: '45 min de foco estratégico sin notificaciones en mi proyecto',
    days: [1, 2, 4],
    xp: '+150 XP / sem',
  },
];

const WEEK_LABELS = [
  { d: 1, l: 'L' },
  { d: 2, l: 'M' },
  { d: 3, l: 'X' },
  { d: 4, l: 'J' },
  { d: 5, l: 'V' },
  { d: 6, l: 'S' },
  { d: 0, l: 'D' },
];

function TestimonialCard({ item }: { item: TestimonialItem }) {
  return (
    <article className="landing-tcard">
      <div className="landing-tcard__top">
        <div className="landing-tcard__author">
          <span
            className="landing-tcard__avatar"
            style={{ backgroundColor: item.avatarBg }}
            aria-hidden="true"
          >
            {item.initials}
          </span>
          <div>
            <h3 className="landing-tcard__name">{item.name}</h3>
            <p className="landing-tcard__role">{item.role}</p>
          </div>
        </div>
        <span className={`landing-tcard__badge landing-tcard__badge--${item.areaTone}`}>
          {item.area}
        </span>
      </div>

      <p className="landing-tcard__quote">“{item.quote}”</p>

      <div className="landing-tcard__stars" aria-label="5 de 5 estrellas">
        ★★★★★
      </div>
    </article>
  );
}

export function LandingScreen({ onRegister, onLogin }: LandingScreenProps) {
  const [selectedAreaId, setSelectedAreaId] = useState<string>('bienestar');
  const [marqueePaused, setMarqueePaused] = useState<boolean>(false);

  const activeShowcase =
    AREA_SHOWCASE.find(a => a.id === selectedAreaId) || AREA_SHOWCASE[0];

  return (
    <div className="landing-viewport" id="conquo-landing-page">
      {/* ====================================================================
          1. STICKY WHITE NAVBAR — Imagotipo primario sobre Blanco (Pág. 15)
          ==================================================================== */}
      <header className="landing-nav">
        <div className="landing-nav__inner">
          <a href="#top" className="landing-nav__brand" aria-label="Inicio de Conquo">
            <ConquoLogo variant="primary" height={38} />
          </a>

          <nav className="landing-nav__links" aria-label="Secciones principales">
            <a href="#funcionalidades">Funcionalidades</a>
            <a href="#conqui-ia">Conqui IA</a>
            <a href="#categorias">Categorías +</a>
            <a href="#testimonios">Testimonios</a>
            <a href="#planes">Planes</a>
          </nav>

          <div className="landing-nav__actions">
            <button
              type="button"
              id="btn-nav-login"
              className="landing-btn landing-btn--ghost-dark"
              onClick={onLogin}
            >
              Ingresar
            </button>
            <button
              type="button"
              id="btn-nav-register"
              className="landing-btn landing-btn--lime-bordered"
              onClick={onRegister}
            >
              Registrarse
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ==================================================================
            2. HERO SECTION — Manual de Marca Págs. 6, 7, 26, 29 y 34
            ================================================================== */}
        <section className="landing-hero">
          <div className="landing-hero__orb landing-hero__orb--violet" aria-hidden="true" />
          <div className="landing-hero__orb landing-hero__orb--lime" aria-hidden="true" />
          <div className="landing-hero__orb landing-hero__orb--coral" aria-hidden="true" />

          <div className="landing-hero__grid">
            <div className="landing-hero__copy">
              <div className="landing-eyebrow-pill">
                <span className="landing-eyebrow-pill__dot" aria-hidden="true" />
                <span>SISTEMA SOBRE MOTIVACIÓN · WIN THE DAY, EVERY DAY</span>
              </div>

              <h1 className="landing-hero__title">
                Una{' '}
                <span className="landing-brush-word">
                  <DoodleScribble color="#D1FF74" />
                  <span className="landing-expressive">app</span>
                </span>{' '}
                para salir del{' '}
                <span className="landing-underline-word">
                  piloto automático
                  <DoodleUnderline color="#D2B3FF" className="landing-underline-svg" />
                  <DoodleBurst color="#D1FF74" width={30} height={30} className="landing-title-burst" />
                </span>
              </h1>

              <p className="landing-hero__subtitle">
                <strong>Conquo hace foco. Escucha. Acompaña. Impulsa.</strong> Diseñá objetivos
                claros junto a <strong>Conqui IA</strong>, organizalos en{' '}
                <strong>Relaciones, Bienestar, Finanzas</strong> o creá tus propias categorías con{' '}
                <strong>+</strong>, soltá tu mente en <strong>Mi Diario</strong> y transformá tu
                intención en acción diaria sostenible.
              </p>

              <div className="landing-hero__ctas">
                <button
                  type="button"
                  id="btn-hero-register"
                  className="landing-btn landing-btn--lime landing-btn--lg"
                  onClick={onRegister}
                >
                  <span>Comenzar ahora</span>
                  <span aria-hidden="true">→</span>
                </button>

                <a href="#planes" className="landing-btn landing-btn--glass-lg">
                  Ver planes
                </a>

                <DoodleArrow
                  color="#D1FF74"
                  width={54}
                  height={40}
                  className="landing-hero__doodle-arrow"
                />
              </div>

              <div className="landing-hero__mobile-install">
                <InstallAppCta variant="sheet" id="btn-install-app-landing" />
              </div>

              <div className="landing-hero__trust">
                <div className="landing-hero__avatars" aria-hidden="true">
                  <span style={{ background: '#D2B3FF', color: '#1A1A1A' }}>VG</span>
                  <span style={{ background: '#FF7973', color: '#1A1A1A' }}>MP</span>
                  <span style={{ background: '#FFB273', color: '#1A1A1A' }}>CR</span>
                  <span style={{ background: '#D1FF74', color: '#1A1A1A' }}>LF</span>
                </div>
                <p>
                  <strong>
                    Planes claros: USD {SUBSCRIPTION_PLANS.monthly.priceFormatted}/mes o USD{' '}
                    {SUBSCRIPTION_PLANS.annual.priceFormatted}/año
                  </strong>{' '}
                  · Alta rápida con Email o Google.
                </p>
              </div>
            </div>

            {/* Interactive Phone Preview Mockup */}
            <div className="landing-hero__stage" aria-hidden="true">
              <div className="landing-float-chip landing-float-chip--top">
                <span>🔥 Racha activa · 14 días</span>
                <strong>Nivel Arquitecto</strong>
              </div>

              <div className="landing-phone">
                <div className="landing-phone__topbar">
                  <span className="landing-phone__avatar">S</span>
                  <span className="landing-phone__hello">
                    ¡Hola, <strong>Sofía</strong>!
                  </span>
                  <span className="landing-phone__obj-pill">+ OBJETIVO</span>
                </div>

                <div className="landing-phone__week">
                  {['L 23', 'M 24', 'X 25', 'J 26', 'V 27', 'S 28', 'D 29'].map((lbl, idx) => {
                    const [d, n] = lbl.split(' ');
                    return (
                      <div
                        key={lbl}
                        className={`landing-phone__day ${
                          idx === 4 ? 'landing-phone__day--active' : ''
                        }`}
                      >
                        <span>{d}</span>
                        <strong>{n}</strong>
                      </div>
                    );
                  })}
                </div>

                <div className="landing-phone__rings-card">
                  <svg viewBox="0 0 116 116" className="landing-phone__rings-svg">
                    <g transform="rotate(-90 58 58)">
                      <circle cx="58" cy="58" r="44" stroke="#E6F2FF" strokeWidth="7" fill="none" />
                      <circle cx="58" cy="58" r="34" stroke="#FFF1E2" strokeWidth="7" fill="none" />
                      <circle cx="58" cy="58" r="24" stroke="#FFEAE8" strokeWidth="7" fill="none" />
                      <circle
                        cx="58"
                        cy="58"
                        r="44"
                        stroke="#3D9AFF"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray="232 276"
                        fill="none"
                      />
                      <circle
                        cx="58"
                        cy="58"
                        r="34"
                        stroke="#FFB273"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray="165 214"
                        fill="none"
                      />
                      <circle
                        cx="58"
                        cy="58"
                        r="24"
                        stroke="#FF7973"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray="130 151"
                        fill="none"
                      />
                    </g>
                  </svg>
                  <div className="landing-phone__rings-legend">
                    <div>
                      <i style={{ background: '#3D9AFF' }} /> Bienestar <strong>84%</strong>
                    </div>
                    <div>
                      <i style={{ background: '#FFB273' }} /> Relaciones <strong>77%</strong>
                    </div>
                    <div>
                      <i style={{ background: '#FF7973' }} /> Finanzas <strong>86%</strong>
                    </div>
                    <div>
                      <i style={{ background: '#73BEFF' }} /> + Carrera <strong>90%</strong>
                    </div>
                  </div>
                </div>

                <div className="landing-phone__conqui-card">
                  <div className="landing-phone__conqui-head">
                    <ConquoSymbol size={26} variant="primary" />
                    <div>
                      <strong>Conqui IA · Especialista</strong>
                      <span>Plan de 4 semanas listo ✨</span>
                    </div>
                  </div>
                  <p>
                    “Armé 3 bloques livianos de 25 min para que sostengas tu energía incluso en días
                    intensos.”
                  </p>
                </div>

                <div className="landing-phone__bottomnav">
                  <span className="active">Inicio</span>
                  <span>Desafíos</span>
                  <span className="eye">
                    <ConquoSymbol size={28} variant="primary" />
                  </span>
                  <span>Progreso</span>
                  <span>Diario</span>
                </div>
              </div>

              <div className="landing-float-chip landing-float-chip--bottom">
                <span>🎙️ Nota Flash por voz</span>
                <strong>+30 XP guardados</strong>
              </div>
            </div>
          </div>
        </section>

        {/* ==================================================================
            3. ELECTRIC LIME RIBBON — Valores de Marca (Pág. 7)
            ================================================================== */}
        <div className="landing-lime-strip" aria-label="Valores esenciales de Conquo">
          <div className="landing-lime-strip__inner">
            <span>✦ AUTOCONCIENCIA</span>
            <span>✦ ACCIÓN DIARIA</span>
            <span>✦ CLARIDAD Y FOCO</span>
            <span>✦ PROGRESO SOSTENIBLE</span>
            <span>✦ SISTEMA SOBRE MOTIVACIÓN</span>
          </div>
        </div>

        {/* ==================================================================
            4. CONCEPTO DE IDENTIDAD (Pág. 11) + BENTO FEATURES (#funcionalidades)
            ================================================================== */}
        <section className="landing-section landing-section--light" id="funcionalidades">
          <div className="landing-container">
            <div className="landing-section__head">
              <span className="landing-kicker">EL MÉTODO CONQUO</span>
              <h2 className="landing-h2">
                De la observación honesta al{' '}
                <span className="landing-expressive-inline">objetivo cumplido</span>.
              </h2>
              <p className="landing-lead">
                Cada detalle de nuestra identidad une autoconciencia con ejecución diaria: primero
                miramos dónde estás hoy y luego enfocamos en un blanco concreto.
              </p>
            </div>

            {/* Concepto de Identidad (Manual Pág. 11) + Coaches (Manual Pág. 8) */}
            <div className="landing-concept-grid">
              <article className="landing-concept-card landing-concept-card--lavender">
                <div className="landing-concept-card__head">
                  <span className="landing-pill-tag landing-pill-tag--dark">
                    1 · OBSERVACIÓN Y ANÁLISIS
                  </span>
                  <DoodleFrame color="#1A1A1A" width={32} height={32} />
                </div>
                <h3>Mirar con claridad para salir de la dispersión.</h3>
                <p>
                  Las miradas de nuestra <strong>o</strong> y <strong>q</strong> representan
                  autoconciencia sin juicio: detectar qué te frena, registrar cómo te sentís y elegir
                  con intención.
                </p>
              </article>

              <article className="landing-concept-card landing-concept-card--lime">
                <div className="landing-concept-card__head">
                  <span className="landing-pill-tag landing-pill-tag--dark">
                    2 · OBJETIVOS Y PRECISIÓN
                  </span>
                  <ConquoSymbol size={34} variant="primary" />
                </div>
                <h3>Un sistema claro que convierte foco en hábito.</h3>
                <p>
                  El símbolo final de <strong>conquo</strong> es tu blanco diario: desafíos de 4
                  semanas, tareas puntuales y seguimiento visual para ganar el día, todos los días.
                </p>
              </article>

              <article className="landing-concept-card landing-concept-card--grey">
                <div className="landing-concept-card__head">
                  <span className="landing-pill-tag landing-pill-tag--lilac">
                    PERSONAS, LÍDERES & COACHES
                  </span>
                  <DoodleBurst color="#1A1A1A" width={30} height={30} />
                </div>
                <h3>Ideal para tu evolución personal o para acompañar procesos.</h3>
                <p>
                  Diseñado para personas en transición, profesionales exigentes y{' '}
                  <strong>coaches del desarrollo personal</strong> que buscan estructura real entre
                  sesiones.
                </p>
              </article>
            </div>

            <div className="landing-bento" id="conqui-ia">
              {/* Bento 1: Conqui IA — Lavender Flow + Core Black (WCAG VÁLIDO Pág. 20) */}
              <article className="landing-bento-card landing-bento-card--lavender landing-bento-card--wide">
                <div className="landing-bento-card__top">
                  <span className="landing-pill-tag landing-pill-tag--dark">CONQUI IA</span>
                  <ConquoSymbol size={40} variant="primary" />
                </div>
                <h3>Tu coach especialista que convierte deseos vagos en planes de 4 semanas.</h3>
                <p>
                  En solo 5 preguntas clave, Conqui entiende tu contexto, mejora la redacción de tu
                  objetivo y diseña actividades semanales con recursos prácticos sin sobrecargarte.
                </p>
                <div className="landing-mini-chat">
                  <div className="landing-mini-chat__ai">
                    1️⃣ ¿En qué momento del día sentís más calma para dedicarte 20 minutos?
                  </div>
                  <div className="landing-mini-chat__user">
                    A las 8:00 antes de abrir el correo del trabajo 🙌
                  </div>
                </div>
              </article>

              {/* Bento 2: Edit, Pause & Delete Unified */}
              <article className="landing-bento-card landing-bento-card--lime">
                <span className="landing-pill-tag landing-pill-tag--dark">SIN CULPA NI FRICCIÓN</span>
                <h3>Editá, pausá o evolucioná objetivos y desafíos.</h3>
                <p>
                  Un mismo mecanismo simple en toda la app: si te vas de viaje o cambia tu semana,
                  pausás por rango de fechas y retomás intacto cuando vuelvas.
                </p>
                <div className="landing-status-demo">
                  <span>Desafío activo · 4 sem</span>
                  <div>
                    <i>✎</i>
                    <i>⏸</i>
                    <i>🗑</i>
                  </div>
                </div>
              </article>

              {/* Bento 3: Mi Diario & Flash Voice Notes */}
              <article className="landing-bento-card landing-bento-card--coral">
                <span className="landing-pill-tag landing-pill-tag--white">MI DIARIO + VOZ</span>
                <h3>Despejá tu mente con Notas Flash y registro emocional.</h3>
                <p>
                  Dictá pensamientos al instante con micrófono, elegí tu estado de ánimo y etiquetas
                  de sensaciones, o conversá sobre cualquier nota directo con Conqui IA.
                </p>
              </article>

              {/* Bento 4: 4 Hand-Drawn Gamification Levels */}
              <article className="landing-bento-card landing-bento-card--dark landing-bento-card--wide">
                <div className="landing-bento-card__top">
                  <span className="landing-pill-tag landing-pill-tag--lilac">MI PROGRESO · XP</span>
                  <span className="landing-xp-chip">+50 XP por hábito · +200 XP por desafío</span>
                </div>
                <h3>Cuatro niveles de conciencia que celebran tu constancia real.</h3>
                <p>
                  Sumá puntos y rachas verificadas cada día para evolucionar desde tu primer paso
                  hasta la maestría personal.
                </p>
                <div className="landing-levels-row">
                  {GAMIFICATION_LEVELS.map((lvl, idx) => (
                    <div
                      key={lvl.level}
                      className={`landing-level-pill ${
                        idx === 0
                          ? 'active'
                          : idx === GAMIFICATION_LEVELS.length - 1
                            ? 'landing-level-pill--lime'
                            : ''
                      }`.trim()}
                    >
                      <strong>
                        {lvl.level}. {lvl.name}
                      </strong>
                      <span>{lvl.minXp.toLocaleString('es-AR')} XP</span>
                    </div>
                  ))}
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* ==================================================================
            5. INTERACTIVE CATEGORIES (+) SHOWCASE (#categorias)
            ================================================================== */}
        <section className="landing-section landing-section--lavender" id="categorias">
          <div className="landing-container">
            <div className="landing-section__head">
              <span className="landing-kicker landing-kicker--dark">ÁREAS A TU MEDIDA</span>
              <h2 className="landing-h2">
                Empezá por 3 pilares esenciales o<br />
                creá <em>infinitas categorías con +</em>
              </h2>
              <p className="landing-lead">
                Probá tocar cada categoría para ver cómo Conquo transforma un área de tu vida en un
                objetivo y un desafío semanal concreto:
              </p>
            </div>

            <div className="landing-cat-tabs" role="tablist" aria-label="Explorar categorías">
              {AREA_SHOWCASE.map(area => {
                const active = area.id === activeShowcase.id;
                return (
                  <button
                    key={area.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`landing-cat-tab ${active ? 'landing-cat-tab--active' : ''}`}
                    onClick={() => setSelectedAreaId(area.id)}
                  >
                    <span
                      className="landing-cat-tab__dot"
                      style={{ backgroundColor: area.color }}
                      aria-hidden="true"
                    />
                    <span>{area.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="landing-cat-showcase" key={activeShowcase.id}>
              <div className="landing-cat-showcase__left">
                <span
                  className="landing-cat-showcase__tag"
                  style={{ backgroundColor: activeShowcase.color }}
                >
                  {activeShowcase.tag}
                </span>
                <h3>“{activeShowcase.objective}”</h3>
                <p>
                  Podés elegir ícono, color distintivo y subtemas personalizados al tocar{' '}
                  <strong>+ Categoría</strong> en Inicio, Mis Desafíos, Mi Progreso o Mi Diario.
                </p>
                <button
                  type="button"
                  className="landing-btn landing-btn--dark"
                  onClick={onRegister}
                >
                  Crear mi objetivo en {activeShowcase.name.replace('+ ', '')} →
                </button>
              </div>

              <div className="landing-cat-showcase__right">
                <div className="landing-cat-demo-card">
                  <div className="landing-cat-demo-card__head">
                    <strong>{activeShowcase.challenge}</strong>
                    <span>{activeShowcase.xp}</span>
                  </div>
                  <p className="landing-cat-demo-card__habit">{activeShowcase.habit}</p>
                  <div className="landing-cat-demo-days">
                    {WEEK_LABELS.map(w => {
                      const on = activeShowcase.days.includes(w.d);
                      return (
                        <span key={w.d} className={on ? 'on' : ''}>
                          {on ? '✓' : w.l}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ==================================================================
            6. TWO-LINE MOVING TESTIMONIALS (10 PER LINE = 20 UNIQUE STORIES)
            ================================================================== */}
        <section className="landing-testimonials" id="testimonios">
          <div className="landing-container">
            <div className="landing-testimonials__header">
              <div>
                <span className="landing-kicker landing-kicker--lime">
                  COMUNIDAD CONQUO · 20 HISTORIAS REALES
                </span>
                <h2 className="landing-h2 landing-h2--white">
                  Personas reales cumpliendo metas{' '}
                  <span className="landing-lime-text">todos los días.</span>
                </h2>
              </div>

              <button
                type="button"
                id="btn-toggle-testimonials-motion"
                className="landing-pause-btn"
                onClick={() => setMarqueePaused(prev => !prev)}
              >
                {marqueePaused ? '▶ Reanudar movimiento' : '⏸ Pausar movimiento'}
              </button>
            </div>
          </div>

          <div
            className={`landing-marquee-stack ${
              marqueePaused ? 'landing-marquee-stack--paused' : ''
            }`}
          >
            {/* LÍNEA 1: 10 testimonios en movimiento continuo hacia la izquierda */}
            <div className="landing-marquee" aria-label="Testimonios fila 1">
              <div className="landing-marquee__track landing-marquee__track--left">
                <div className="landing-marquee__group" id="testimonials-line-1">
                  {TESTIMONIALS_ROW_1.map(item => (
                    <TestimonialCard key={item.id} item={item} />
                  ))}
                </div>
                <div className="landing-marquee__group" aria-hidden="true">
                  {TESTIMONIALS_ROW_1.map(item => (
                    <TestimonialCard key={`${item.id}-clone`} item={item} />
                  ))}
                </div>
              </div>
            </div>

            {/* LÍNEA 2: 10 testimonios en movimiento continuo hacia la derecha */}
            <div className="landing-marquee" aria-label="Testimonios fila 2">
              <div className="landing-marquee__track landing-marquee__track--right">
                <div className="landing-marquee__group" id="testimonials-line-2">
                  {TESTIMONIALS_ROW_2.map(item => (
                    <TestimonialCard key={item.id} item={item} />
                  ))}
                </div>
                <div className="landing-marquee__group" aria-hidden="true">
                  {TESTIMONIALS_ROW_2.map(item => (
                    <TestimonialCard key={`${item.id}-clone`} item={item} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ==================================================================
            7. PRICING / SUBSCRIPTION PLANS SECTION (#planes)
            ================================================================== */}
        <section className="landing-section landing-pricing-section" id="planes">
          <div className="landing-container">
            <div className="landing-section__head">
              <span className="landing-kicker landing-kicker--dark">
                SUSCRIPCIÓN SIMPLE Y TRANSPARENTE
              </span>
              <h2 className="landing-h2">
                Elegí el <em>plan</em> que mejor se adapte<br />a tu momento actual.
              </h2>
              <p className="landing-lead">
                Dos opciones en dólares (USD), con acceso total a todas las herramientas de Conquo
                en tu computadora y en tu celular.
              </p>
            </div>

            <div className="landing-pricing-grid">
              {/* Plan Mensual */}
              <article className="landing-plan-card" id="landing-plan-monthly">
                <div className="landing-plan-card__head">
                  <span className="landing-plan-card__pill">FLEXIBLE MES A MES</span>
                  <span className="landing-plan-card__currency">USD</span>
                </div>

                <div className="landing-plan-card__price-row">
                  <strong className="landing-plan-card__price">
                    {SUBSCRIPTION_PLANS.monthly.priceFormatted}
                  </strong>
                  <span className="landing-plan-card__unit">
                    {SUBSCRIPTION_PLANS.monthly.periodUnit}
                  </span>
                </div>

                <h3 className="landing-plan-card__name">
                  Plan {SUBSCRIPTION_PLANS.monthly.name}
                </h3>
                <p className="landing-plan-card__tagline">
                  {SUBSCRIPTION_PLANS.monthly.landingTagline}
                </p>

                <ul className="landing-plan-card__list">
                  {SUBSCRIPTION_BENEFITS.map(item => (
                    <li key={item}>
                      <span aria-hidden="true">✓</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  id="btn-landing-plan-monthly"
                  className="landing-btn landing-btn--dark landing-plan-card__cta"
                  onClick={onRegister}
                >
                  {SUBSCRIPTION_PLANS.monthly.ctaLabel} →
                </button>
              </article>

              {/* Plan Anual (Featured Lime Card) */}
              <article
                className="landing-plan-card landing-plan-card--annual"
                id="landing-plan-annual"
              >
                <div className="landing-plan-card__ribbon">
                  {SUBSCRIPTION_PLANS.annual.bestBanner}
                </div>

                <div className="landing-plan-card__head">
                  <span className="landing-plan-card__pill landing-plan-card__pill--dark">
                    PLAN RECOMENDADO
                  </span>
                  <span className="landing-plan-card__save">
                    {SUBSCRIPTION_PLANS.annual.savingsBadge}
                  </span>
                </div>

                <div className="landing-plan-card__price-row">
                  <strong className="landing-plan-card__price">
                    {SUBSCRIPTION_PLANS.annual.priceFormatted}
                  </strong>
                  <span className="landing-plan-card__unit">
                    {SUBSCRIPTION_PLANS.annual.periodUnit}
                  </span>
                </div>

                <div className="landing-plan-card__equiv">
                  Equivale a <strong>{SUBSCRIPTION_PLANS.annual.monthlyEquivalentFormatted}</strong>{' '}
                  facturado anualmente
                </div>

                <h3 className="landing-plan-card__name">
                  Plan {SUBSCRIPTION_PLANS.annual.name}
                </h3>
                <p className="landing-plan-card__tagline">
                  {SUBSCRIPTION_PLANS.annual.landingTagline}
                </p>

                <ul className="landing-plan-card__list">
                  {SUBSCRIPTION_BENEFITS.map(item => (
                    <li key={item}>
                      <span aria-hidden="true">✓</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  id="btn-landing-plan-annual"
                  className="landing-btn landing-btn--dark landing-plan-card__cta"
                  onClick={onRegister}
                >
                  {SUBSCRIPTION_PLANS.annual.ctaLabel} →
                </button>
              </article>
            </div>
          </div>
        </section>

        {/* ==================================================================
            8. FINAL VIBRANT CTA BANNER
            ================================================================== */}
        <section className="landing-final-cta">
          <div className="landing-container">
            <div className="landing-final-cta__box">
              <div className="landing-final-cta__symbol">
                <ConquoSymbol size={52} variant="primary" />
              </div>

              <h2>
                Empezá hoy tu primer{' '}
                <em>desafío consciente.</em>
              </h2>

              <p>
                Creá tu cuenta en segundos con verificación de seguridad por correo o con Google y
                elegí tu plan Mensual (USD {SUBSCRIPTION_PLANS.monthly.priceFormatted}) o Anual (USD{' '}
                {SUBSCRIPTION_PLANS.annual.priceFormatted}).
              </p>

              <div className="landing-final-cta__buttons">
                <button
                  type="button"
                  id="btn-cta-register"
                  className="landing-btn landing-btn--lime landing-btn--lg"
                  onClick={onRegister}
                >
                  Registrarse ahora →
                </button>

                <button
                  type="button"
                  id="btn-cta-login"
                  className="landing-btn landing-btn--glass-lg"
                  onClick={onLogin}
                >
                  Ingresar a mi cuenta
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ====================================================================
          9. FOOTER — Core Black (#1A1A1A) + Negativo Blanco Oficial (Págs. 15 y 37)
          ==================================================================== */}
      <footer className="landing-footer">
        <div className="landing-container landing-footer__inner">
          <div className="landing-footer__brand">
            <ConquoLogo variant="negative" height={36} />
            <p>
              Conquo hace foco. Escucha. Acompaña. Impulsa. · Sistema de acción consciente para
              Relaciones, Bienestar, Finanzas y más.
            </p>
          </div>

          <div className="landing-footer__links">
            <button type="button" onClick={onRegister}>
              Registrarse
            </button>
            <button type="button" onClick={onLogin}>
              Ingresar
            </button>
            <a href="#funcionalidades">Funcionalidades</a>
            <a href="#planes">Planes</a>
            <a href="#testimonios">Testimonios</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
