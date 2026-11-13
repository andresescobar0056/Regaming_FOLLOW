/**
 * featured.controller.js
 *
 * Controla el endpoint GET /api/games/featured.
 * Devuelve el personaje destacado: un protagonista de franquicia grande
 * elegido al azar desde Wikidata/Wikipedia, que cambia cada hora.
 * La lista curada CHARACTERS queda como respaldo si las APIs fallan.
 * (fetchGameData / GAME_IDS se conservan por si se quiere volver a
 * destacar juegos.)
 */

const steam = require('../services/steamStore');
const characters = require('../services/characters');

// ─── CACHÉ EN MEMORIA ────────────────────────────────────────────────────────
// Guarda el destacado activo y el momento en que se generó.
// Se invalida automáticamente al cumplirse el TTL de 12 horas.
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas en milisegundos

let cache = {
    data: null,       // El objeto destacado serializado
    generatedAt: 0,   // Timestamp en ms cuando se generó
    slotIndex: -1     // Índice del slot usado (para evitar repetir)
};

// ─── PERSONAJES CURADOS ───────────────────────────────────────────────────────
// Lista de personajes icónicos con su juego de referencia.
// rawgGameId: ahora es el appid de Steam del juego al que pertenece el personaje
// (se conserva el nombre del campo para no cambiar la respuesta del endpoint).
// Esto evita dependencia de una API externa de personajes que no existe abiertamente.
const CHARACTERS = [
    {
        name: 'Kratos',
        game: 'God of War',
        rawgGameId: 1593500,
        role: 'Protagonista',
        image: 'https://i.blogs.es/08d770/por-que-kratos-es-inmortal/1366_2000.png',
        descriptionEs: 'Kratos, el Fantasma de Esparta, es un guerrero espartano que ascendió a convertirse en el Dios de la Guerra. Tras destruir el panteón griego, comenzó una nueva vida en los reinos nórdicos junto a su hijo Atreus. Su historia es un viaje de redención, paternidad y supervivencia frente a dioses y monstruos de diversas mitologías.'
    },
    {
        name: 'Arthur Morgan',
        game: 'Red Dead Redemption 2',
        rawgGameId: 1174180,
        role: 'Protagonista',
        image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1174180/library_600x900_2x.jpg',
        descriptionEs: 'Arthur Morgan es el protagonista de Red Dead Redemption 2. Forajido de corazón noble, es el lugarteniente principal de la banda Van der Linde. Su historia explora la lealtad, la moralidad y el declive del salvaje oeste americano con una profundidad narrativa excepcional.'
    },
    {
        name: 'Master Chief',
        game: 'Halo: Combat Evolved',
        rawgGameId: 976730,
        role: 'Protagonista',
        image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/976730/library_600x900_2x.jpg',
        descriptionEs: 'John-117, conocido como Master Chief, es el supersoldado Spartan más famoso de la humanidad. Ha combatido durante décadas contra el Covenant y el Flood para salvar a la humanidad de la extinción. Su historia de sacrificio, deber y resistencia lo convierte en un icono de los videojuegos de ciencia ficción.'
    },
    {
        name: 'Aloy',
        game: 'Horizon Zero Dawn',
        rawgGameId: 1151640,
        role: 'Protagonista',
        image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1151640/library_600x900_2x.jpg',
        descriptionEs: 'Aloy es una cazadora y paria de la tribu Nora que descubre los secretos de un mundo postapocalíptico dominado por máquinas mecánicas con forma animal. Valiente, curiosa e inteligente, su búsqueda de identidad la lleva a desentrañar el misterio de su propia existencia y salvar a la humanidad.'
    },
    {
        name: 'Geralt de Rivia',
        game: 'The Witcher 3: Wild Hunt',
        rawgGameId: 292030,
        role: 'Protagonista',
        image: 'https://media.rawg.io/media/games/618/618c2031a07bbff6b4f611f10b6bcdbc.jpg',
        descriptionEs: 'Geralt de Rivia es un brujo: un cazador de monstruos mutado con poderes sobrenaturales. Cínico pero noble en el fondo, recorre el Continente buscando a Ciri, su hija adoptiva. Su universo, basado en las novelas de Andrzej Sapkowski, es uno de los más ricos y moralmente complejos de los videojuegos.'
    },
    {
        name: 'Joel Miller',
        game: 'The Last of Us',
        rawgGameId: 1888930,
        role: 'Protagonista',
        image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1888930/library_600x900_2x.jpg',
        descriptionEs: 'Joel Miller es un sobreviviente endurecido en un mundo devastado por una infección fúngica. Encargado de escoltar a Ellie, una adolescente inmune, a través de los Estados Unidos en ruinas, su relación con ella transforma su visión del mundo. Un personaje de una profundidad emocional raramente vista en los videojuegos.'
    },
    {
        name: 'Ezio Auditore',
        game: 'Assassin\'s Creed II',
        rawgGameId: 33230,
        role: 'Protagonista',
        image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/33230/library_600x900_2x.jpg',
        descriptionEs: 'Ezio Auditore da Firenze es el asesino más carismático de la saga. Nacido en la Florencia del Renacimiento, su búsqueda de venganza por la muerte de su familia lo lleva a convertirse en el Maestro Asesino más legendario de su época. Símbolo de elegancia, astucia y determinación.'
    },
    {
        name: 'Link',
        game: 'The Legend of Zelda: Breath of the Wild',
        rawgGameId: null,
        externalUrl: 'https://www.zelda.com/breath-of-the-wild/',
        role: 'Protagonista',
        image: 'https://upload.wikimedia.org/wikipedia/en/thumb/c/c6/The_Legend_of_Zelda_Breath_of_the_Wild.jpg/500px-The_Legend_of_Zelda_Breath_of_the_Wild.jpg',
        descriptionEs: 'Link es el héroe eterno de Hyrule, portador del Coraje de la Trifuerza. En Breath of the Wild, despierta sin memoria en un mundo destruido por Calamity Ganon y debe reconstruir su pasado mientras salva el reino. Su aventura en un mundo abierto revolucionó el género de acción-aventura.'
    }
];

// ─── POOL DE JUEGOS ───────────────────────────────────────────────────────────
// appids de Steam de juegos populares para usar como fuente de juegos destacados.
// Se seleccionan aleatoriamente según el slot del ciclo.
const GAME_IDS = [
    292030,  // The Witcher 3
    1174180, // Red Dead Redemption 2
    489830,  // The Elder Scrolls V: Skyrim Special Edition
    620,     // Portal 2
    105600,  // Terraria
    550,     // Left 4 Dead 2
    33230,   // Assassin's Creed II
    1245620, // Elden Ring
    1151640, // Horizon Zero Dawn
    413150,  // Stardew Valley
    8870,    // BioShock Infinite
    1888930, // The Last of Us Part I
    1593500, // God of War
    814380,  // Sekiro: Shadows Die Twice
    367520   // Hollow Knight
];

// ─── UTILIDADES ───────────────────────────────────────────────────────────────

/**
 * Calcula el índice del slot actual basado en bloques de 12 horas
 * desde el epoch Unix. Determinista: todos los usuarios en el mismo
 * bloque de 12h ven el mismo índice.
 */
function getCurrentSlotIndex() {
    return Math.floor(Date.now() / CACHE_TTL_MS);
}

/**
 * Distribuye los slots alternando entre personajes y juegos de forma
 * que la secuencia nunca repita el mismo tipo dos veces seguidas.
 * Slot par  → juego
 * Slot impar → personaje
 */
function getContentTypeForSlot(slotIndex) {
    return slotIndex % 2 === 0 ? 'game' : 'character';
}

/**
 * Dado un slotIndex, elige un elemento del pool correspondiente
 * usando el módulo sobre la longitud del pool.
 */
function pickIndexFromPool(slotIndex, poolLength) {
    // Mezcla el slot con un desplazamiento primo para evitar patrones obvios
    return (slotIndex * 7 + 3) % poolLength;
}

// ─── OBTENCIÓN DE DATOS ───────────────────────────────────────────────────────

/**
 * Obtiene los detalles completos de un juego desde la tienda de Steam
 * (la descripción ya viene en español).
 */
async function fetchGameData(gameId) {
    const result = await steam.getGame(gameId);
    const game = result && result.game;

    if (!game || !game.background_image) {
        throw new Error(`Game ${gameId} has no image`);
    }

    return {
        type: 'game',
        id: game.id,
        name: game.name,
        // Arte grande oficial de Steam (existe para todos los juegos de GAME_IDS)
        image: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.id}/library_hero.jpg`,
        description: steam.stripHtml(game.description) || game.description_raw,
        rating: game.rating,
        released: game.released,
        genres: (game.genres || []).map(g => g.name),
        platforms: (game.platforms || []).slice(0, 4).map(p => p.platform.name),
        // URL a la página de detalles del juego
        detailUrl: `game-details.html?id=${game.id}`
    };
}

/**
 * Obtiene los datos de un personaje curado.
 */
async function fetchCharacterData(character) {
    let gameRawgId = character.rawgGameId;

    return {
        type: 'character',
        name: character.name,
        image: character.image,
        game: character.game,
        gameRawgId: gameRawgId,
        role: character.role,
        description: character.descriptionEs,
        // El botón "Ver juego" lleva al detalle del juego al que pertenece
        detailUrl: character.externalUrl || `game-details.html?id=${gameRawgId}`
    };
}

// ─── CONTROLADOR PRINCIPAL ────────────────────────────────────────────────────

// Cada cuánto cambia el personaje destacado (mismo personaje para todos durante ese tiempo)
const CHARACTER_ROTATION_MS = 60 * 60 * 1000; // 1 hora

/**
 * GET /api/games/featured
 *
 * Responde con el personaje destacado del turno actual:
 * - Un protagonista de una franquicia grande, elegido al azar desde
 *   Wikidata/Wikipedia (services/characters.js). Cambia cada hora y no
 *   repite los de los turnos recientes.
 * - Todos los usuarios ven el mismo personaje durante el mismo turno.
 * - Si las APIs fallan, usa la lista curada CHARACTERS como respaldo.
 */
const getFeatured = async (req, res, next) => {
    try {
        const currentSlot = Math.floor(Date.now() / CHARACTER_ROTATION_MS);

        // ── Servir desde caché si el turno no ha cambiado ─────────────────────
        if (cache.data && cache.slotIndex === currentSlot && Date.now() < (cache.expiresAt || Infinity)) {
            return res.json({ success: true, featured: cache.data, fromCache: true });
        }

        let featuredData = null;
        let fromFallback = false;
        try {
            featuredData = await characters.featuredCharacter(currentSlot);
        } catch (err) {
            // Respaldo: personaje de la lista curada
            console.warn('Personaje destacado desde APIs no disponible, usando lista curada:', err.message);
            const charIndex = pickIndexFromPool(currentSlot, CHARACTERS.length);
            featuredData = await fetchCharacterData(CHARACTERS[charIndex]);
            fromFallback = true;
        }

        // ── Guardar en caché ─────────────────────────────────────────────────
        // El respaldo solo se guarda 5 minutos, para volver a intentar con las APIs
        cache.data = featuredData;
        cache.slotIndex = currentSlot;
        cache.generatedAt = Date.now();
        cache.expiresAt = fromFallback ? Date.now() + 5 * 60 * 1000 : Infinity;

        res.json({ success: true, featured: featuredData, fromCache: false });

    } catch (error) {
        console.error('Error in getFeatured:', error.message);
        next(error);
    }
};

module.exports = { getFeatured };
