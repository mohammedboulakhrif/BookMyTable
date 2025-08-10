const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { sendVerificationCode } = require('../services/emailService');

// Route pour envoyer le code de vérification
router.post('/send-verification', async (req, res) => {
    try {
        const { email, code } = req.body;

        // Vérifier si l'email existe déjà
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({ message: 'Un utilisateur avec cet email existe déjà' });
        }

        // Envoyer l'email avec le code
        const emailSent = await sendVerificationCode(email, code);
        
        if (!emailSent) {
            throw new Error('Erreur lors de l\'envoi de l\'email');
        }

        res.status(200).json({ message: 'Code de vérification envoyé avec succès' });
    } catch (error) {
        console.error('Erreur lors de l\'envoi du code de vérification:', error);
        res.status(500).json({ 
            message: 'Erreur lors de l\'envoi du code de vérification',
            error: error.message 
        });
    }
});

// Route d'inscription
router.post('/register', async (req, res) => {
    try {
        const { firstName, lastName, email, password, role } = req.body;

        // Vérifier si l'utilisateur existe déjà
        let user = await User.findOne({ email });
        if (user) {
            return res.status(400).json({ message: 'Un utilisateur avec cet email existe déjà' });
        }

        // Créer un nouvel utilisateur
        user = new User({
            name: `${firstName} ${lastName}`,
            email,
            password,
            role: role || 'client'
        });

        // Hasher le mot de passe
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(password, salt);

        await user.save();

        // Créer et renvoyer le token
        const payload = {
            id: user.id,
            role: user.role
        };

        const token = jwt.sign(
            payload,
            process.env.JWT_SECRET || 'your-secret-key',
            { expiresIn: '24h' }
        );

        res.status(201).json({
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Erreur lors de l\'inscription' });
    }
});

// Route de connexion
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        // Vérifier si l'utilisateur existe
        const user = await User.findOne({ email }).populate('restaurant', 'name');
        if (!user) {
            return res.status(400).json({ message: 'Email ou mot de passe incorrect' });
        }

        // Vérifier le mot de passe
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Email ou mot de passe incorrect' });
        }

        // Créer et renvoyer le token
        const payload = {
            id: user.id,
            role: user.role
        };

        const token = jwt.sign(
            payload,
            process.env.JWT_SECRET || 'your-secret-key',
            { expiresIn: '24h' }
        );

        res.json({
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                position: user.position,
                restaurant: user.restaurant,
                isFirstLogin: user.isFirstLogin
            }
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Erreur lors de la connexion' });
    }
});

// Route pour obtenir l'utilisateur courant
router.get('/me', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        res.json(user);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ message: 'Erreur lors de la récupération de l\'utilisateur' });
    }
});

// Route pour changer le mot de passe (première connexion)
router.post('/change-password', auth, async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        // Récupérer l'utilisateur
        const user = await User.findById(req.user.id);
        if (!user) {
            return res.status(404).json({ message: 'Utilisateur non trouvé' });
        }

        // Vérifier le mot de passe actuel
        const isMatch = await bcrypt.compare(currentPassword, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Mot de passe actuel incorrect' });
        }

        // Valider le nouveau mot de passe
        if (newPassword.length < 6) {
            return res.status(400).json({ message: 'Le nouveau mot de passe doit contenir au moins 6 caractères' });
        }

        // Hasher le nouveau mot de passe
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(newPassword, salt);

        // Mettre à jour le mot de passe et marquer que ce n'est plus la première connexion
        user.password = hashedPassword;
        user.isFirstLogin = false;
        await user.save();

        res.json({ 
            message: 'Mot de passe changé avec succès',
            isFirstLogin: false
        });
    } catch (err) {
        console.error('Erreur lors du changement de mot de passe:', err);
        res.status(500).json({ message: 'Erreur lors du changement de mot de passe' });
    }
});

module.exports = router; 