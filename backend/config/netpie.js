const mqtt = require('mqtt');
const { joystickTopic, rtcTopic } = require('../models/joystick');

function connectNetpie(joystick) {
    const { NETPIE_CLIENT_ID, NETPIE_TOKEN, NETPIE_SECRET } = process.env;
    if (!NETPIE_CLIENT_ID || !NETPIE_TOKEN) {
        throw new Error('Check NETPIE_CLIENT_ID and NETPIE_TOKEN in .env');
    }

    const client = mqtt.connect('wss://mqtt.netpie.io:443/mqtt', {
        clientId: NETPIE_CLIENT_ID,
        username: NETPIE_TOKEN,
        password: NETPIE_SECRET,
    });

    client.on('connect', () => {
        client.subscribe([joystickTopic, rtcTopic], (error) => {
            if (error) console.error('Joystick subscription:', error.message);
        });
        console.log('Backend connected to NETPIE');
    });
    client.on('message', (topic, payload, packet) => {
        if (!packet.retain) joystick.receive(topic, payload);
    });
    client.on('close', joystick.reset);
    client.on('error', (error) => console.error('NETPIE:', error.message));

    return client;
}

module.exports = connectNetpie;
