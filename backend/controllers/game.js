const config = require('../config/day-config');

// @desc   Get the current game and connection status
// @route  GET /state
// @access Public
exports.getState = (req, res) => {
    const { game, mock, client, joystick } = req.app.locals;
    res.json({
        ...game.state(),
        mock,
        dayDurationMs: config.dayDurationMs,
        netpieConnected: Boolean(client?.connected),
        joystick: joystick.read(),
    });
};

// @desc   Start the daytime shift
// @route  POST /day/start
// @access Public
exports.startDay = (req, res) => {
    res.json(req.app.locals.game.start());
};

// @desc   Start a new game after the previous one ends
// @route  POST /day/replay
// @access Public
exports.replayDay = (req, res) => {
    const session = req.app.locals;
    if (session.game.state().phase === 'ended') {
        session.game = session.newDay();
    }
    res.json(session.game.start());
};

// @desc   Collect a live item and return the updated state
// @route  POST /day/items/:id/collect
// @access Public
exports.collectItem = (req, res) => {
    const { game } = req.app.locals;
    if (!game.collect(req.params.id, 'day')) {
        return res.status(409).json({ error: 'Item is no longer available' });
    }
    res.json(game.state());
};

// @desc   Collect a live star during the night
// @route  POST /night/stars/:id/collect
// @access Public
exports.collectStar = (req, res) => {
    const { game } = req.app.locals;
    if (!game.collect(req.params.id, 'night')) {
        return res.status(409).json({ error: 'Item is no longer available' });
    }
    res.json(game.state());
};

// @desc   Lock the shop once during the current night
// @route  POST /night/security
// @access Public
exports.activateSecurity = (req, res) => {
    const { game } = req.app.locals;
    if (!game.activateSecurity()) {
        return res.status(409).json({ error: 'Security is unavailable' });
    }
    res.json(game.state());
};

// @desc   End the current game and show the final score
// @route  POST /game/quit
// @access Public
exports.quitGame = (req, res) => {
    const { game } = req.app.locals;
    game.quit();
    res.json(game.state());
};

// @desc   Play the customer sound and credit the sale
// @route  POST /events/customer
// @access Public
exports.customerEvent = (req, res) => {
    const session = req.app.locals;
    const game = session.game;
    if (game.state().phase === 'ended') {
        return res.status(409).json({ error: 'The round has ended' });
    }
    if (!session.client?.connected) {
        return res.status(503).json({ error: 'NETPIE is offline' });
    }
    session.playSound('P', (error) => {
        if (error) {
            return res.status(502).json({ error: 'Could not send sound command' });
        }
        const gold = game.manualCustomer();
        if (gold === null || session.game !== game) {
            return res.status(409).json({ error: 'The round has ended' });
        }
        res.json({ event: 'customer', gold });
    });
};
