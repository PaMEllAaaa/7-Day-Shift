const express = require('express');
const { getState, startDay, replayDay, collectItem, collectStar, activateSecurity, customerEvent, quitGame } = require('../controllers/game');

const router = express.Router();

router.get('/state', getState);
router.post('/day/start', startDay);
router.post('/day/replay', replayDay);
router.post('/day/items/:id/collect', collectItem);
router.post('/night/stars/:id/collect', collectStar);
router.post('/night/security', activateSecurity);
router.post('/game/quit', quitGame);
router.post('/events/customer', customerEvent);

module.exports = router;
