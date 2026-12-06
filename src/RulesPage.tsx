import BracketView from './BracketView';
import { EXAMPLE_NAMES, EXAMPLE_SLOTS, EXAMPLE_STATE } from './rulesExample';

export default function RulesPage() {
  return (
    <article className="page rules">
      <h2>Reglas del torneo</h2>
      <p className="mut">Tomamos como referencia el reglamento de la Clash Royale League (CRL), con exactamente dos excepciones. Más abajo se ve qué viene de la CRL y qué decidió esta organización.</p>

      <h3>Cómo avanza cada jugador (ejemplo)</h3>
      <p>
        Este es un torneo de ejemplo con 8 jugadores. Quien <b>gana</b> avanza por la derecha del cuadro y su línea se ilumina. Quien <b>pierde por primera vez</b> cae al
        bracket de perdedores (las cajas rojas de abajo). Quien <b>pierde por segunda vez</b> queda eliminado: en el ejemplo, los jugadores 3 y 7 ya perdieron dos veces y no siguen.
      </p>
      <div className="rulesview">
        <BracketView size={8} state={EXAMPLE_STATE} slots={EXAMPLE_SLOTS} names={EXAMPLE_NAMES} hasPlayers embedded onOpen={() => undefined} />
      </div>
      <p className="mut">Podés acercar, alejar y arrastrar el cuadro. Es solo un ejemplo: no son jugadores ni resultados reales.</p>

      <h3>Reglas de este torneo</h3>
      <h4>Sistema de doble eliminación</h4>
      <ul>
        <li>Todos empiezan en el <b>bracket principal</b>. Un jugador queda eliminado cuando acumula <b>dos derrotas</b>.</li>
        <li>Quien pierde en el bracket principal pasa al <b>bracket de perdedores</b>; quien pierde ahí queda eliminado.</li>
        <li>El torneo es de <b>8 o 16 jugadores</b>. Si hay menos, los lugares libres son pases libres: el rival avanza solo y eso <b>no cuenta como victoria</b>.</li>
        <li>El ganador del bracket principal llega a la <b>Gran Final</b> sin derrotas. El ganador del bracket de perdedores (que se define en el Repechaje) llega con una derrota.</li>
      </ul>
      <h4>Gran Final y Grand Final Reset</h4>
      <ul>
        <li>Si gana la Gran Final quien venía sin derrotas, es el campeón.</li>
        <li>Si gana quien venía del bracket de perdedores, ambos quedan con una derrota y se juega una segunda serie, el <b>Reset</b>. Quien gane el Reset es el campeón.</li>
      </ul>
      <h4>Series: BO3 y BO5</h4>
      <ul>
        <li>Cada enfrentamiento es una serie de <b>batallas amistosas 1 contra 1</b>. En un BO3 gana quien llega primero a 2 victorias; en un BO5, a 3.</li>
        <li>Las rondas iniciales son BO3. Las rondas avanzadas, las finales de ambos brackets, el Repechaje, la Gran Final y el Reset son BO5. El formato de cada partido se ve en su ventana.</li>
        <li>Una serie puede terminar antes: un BO3 puede ser 2-0 y un BO5 puede ser 3-0.</li>
      </ul>
      <h4>Mazos y cartas (las dos excepciones respecto de la CRL)</h4>
      <ul>
        <li><b>No hay cartas prohibidas.</b></li>
        <li><b>Se pueden repetir mazos y cartas</b> entre las partidas de una misma serie.</li>
      </ul>
      <h4>Invitaciones</h4>
      <ul>
        <li>Partida 1: invita el jugador de arriba al de abajo. Partida 2: invita el de abajo al de arriba.</li>
        <li>Partida 3: invita el ganador de la primera partida. Partida 4: invita el rival de quien invitó en la 3. Partida 5: invita otra vez el ganador de la primera partida.</li>
        <li>El sitio muestra siempre a quién le toca invitar.</li>
      </ul>
      <h4>Plazos y ausencias</h4>
      <ul>
        <li>Quien debe invitar tiene <b>5 minutos</b> para enviar la invitación. Si no lo hace, <b>pierde esa partida</b>.</li>
        <li>Enviada la invitación, el rival tiene <b>5 minutos</b> para aceptarla. Si no lo hace, <b>pierde esa partida</b>.</li>
        <li>La ausencia afecta solo a la partida individual: la serie continúa según las victorias acumuladas. Solo se pierde la serie si esas victorias ya la deciden.</li>
        <li>Los 5 minutos para jugar son una estimación para armar el calendario; el juego no permite imponer ese límite técnicamente.</li>
      </ul>
      <h4>Batallas iniciadas</h4>
      <ul>
        <li>Una vez aceptada y comenzada una batalla, <b>su resultado es válido</b>. No se admiten anulaciones por arrepentimiento, excusas posteriores ni acuerdos informales entre jugadores, aunque ambos digan que no debería contar.</li>
        <li>Solo la organización puede intervenir ante una imposibilidad técnica o reglamentaria real, con un motivo y quedando registrado.</li>
        <li>Si una batalla terminara en empate real, no cuenta como partida jugada y se repite (criterio del sistema, inspirado en la CRL).</li>
      </ul>
      <h4>Cómo se registran los resultados y se define el campeón</h4>
      <ul>
        <li>El sistema revisa las batallas entre los dos jugadores de cada llave en la API oficial de Clash Royale y toma su resultado. Los horarios de envío y aceptación de las invitaciones los registra la organización, porque la API no los informa.</li>
        <li>Si algo es dudoso (por ejemplo una batalla fuera de plazo), queda marcado para que lo revise un administrador. Todo cambio manual queda registrado con quién, cuándo y por qué.</li>
        <li>El campeón es quien gana la Gran Final o, si hace falta, el Reset.</li>
      </ul>

      <h3>Referencia: reglamento CRL 2026</h3>
      <p className="mut">Resumen propio de la versión 2.7 del reglamento oficial de la CRL 2026 (enlace oficial: supr.cl/CRL26Rules), consultado a través de una copia de terceros. No es el reglamento de este torneo ni lo reemplaza.</p>
      <div className="tblwrap">
        <table className="tbl wrap">
          <thead><tr><th>Tema</th><th>CRL 2026</th><th>Este torneo</th></tr></thead>
          <tbody>
            <tr><td>Eliminación</td><td>Doble eliminación: se queda afuera quien acumula dos derrotas.</td><td>Igual.</td></tr>
            <tr><td>Series</td><td>BO3 en general; las finales de los brackets y la Gran Final son BO5. En la final mundial, la Gran Final tiene Reset.</td><td>Rondas iniciales BO3; avanzadas y finales BO5; Gran Final y Reset BO5.</td></tr>
            <tr><td>Mazos</td><td>Formato Duels manual: ninguna carta puede repetirse entre las partidas de una misma serie.</td><td><b>Excepción:</b> se pueden repetir mazos y cartas.</td></tr>
            <tr><td>Contenido restringido</td><td>La organización puede restringir cartas o evoluciones; usarlas es una infracción.</td><td><b>Excepción:</b> no hay cartas prohibidas.</td></tr>
            <tr><td>Invitaciones</td><td>Las envía el sistema oficial; en las finales hay 3 minutos en total para enviar y aceptar.</td><td>5 minutos para invitar y 5 para aceptar, con el orden de invitaciones indicado arriba.</td></tr>
            <tr><td>Ausencia</td><td>No aceptar a tiempo da una partida perdida; si ambos faltan, ambos pierden esa partida y nunca la serie entera.</td><td>Se pierde solo la partida individual.</td></tr>
            <tr><td>Desconexiones</td><td>No hay reinicio salvo caída global del servicio del juego.</td><td>El resultado vale; solo la organización puede intervenir ante una imposibilidad real.</td></tr>
          </tbody>
        </table>
      </div>
    </article>
  );
}
