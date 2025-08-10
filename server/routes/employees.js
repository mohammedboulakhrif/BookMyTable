const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Restaurant = require('../models/Restaurant');
const Shift = require('../models/Shift');
const LeaveRequest = require('../models/LeaveRequest');
const auth = require('../middleware/auth');
const { sendEmployeeWelcomeEmail } = require('../services/emailService');

// Fonction pour générer un mot de passe temporaire sécurisé
const generateTemporaryPassword = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
    let password = '';
    for (let i = 0; i < 12; i++) {
        password += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return password;
};

// Créer un employé
router.post('/', auth, async (req, res) => {
    try {
        const { name, email, phone, position, hourlyRate, restaurantId } = req.body;
        
        // Vérifier que l'utilisateur est un restaurateur
        if (req.user.role !== 'restaurateur') {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        // Vérifier que le restaurant appartient au restaurateur
        const restaurant = await Restaurant.findById(restaurantId);
        if (!restaurant || restaurant.owner.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'Restaurant non autorisé' });
        }
        
        // Vérifier si l'email existe déjà
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({ message: 'Un utilisateur avec cet email existe déjà' });
        }
        
        // Générer un mot de passe temporaire sécurisé
        const temporaryPassword = generateTemporaryPassword();
        
        // Hasher le mot de passe
        const hashedPassword = await bcrypt.hash(temporaryPassword, 10);
        
        // Créer l'employé
        const employee = new User({
            name,
            email,
            password: hashedPassword,
            phone,
            role: 'employee',
            employer: req.user._id,
            restaurant: restaurantId,
            position,
            hourlyRate
        });
        
        await employee.save();
        
        // Envoyer l'email de bienvenue avec les informations de connexion
        console.log('Tentative d\'envoi d\'email de bienvenue pour:', {
            employeeName: employee.name,
            employeeEmail: employee.email,
            restaurantName: restaurant.name,
            position: employee.position,
            hourlyRate: employee.hourlyRate,
            phone: employee.phone
        });
        
        const emailSent = await sendEmployeeWelcomeEmail(employee, restaurant, temporaryPassword);
        
        if (emailSent) {
            console.log('✅ Email de bienvenue envoyé avec succès pour l\'employé:', employee.name);
        } else {
            console.error('❌ Échec de l\'envoi de l\'email de bienvenue pour l\'employé:', employee._id);
            console.log('🔧 Mot de passe temporaire à communiquer manuellement:', temporaryPassword);
        }
        
        // Retourner l'employé sans le mot de passe
        const employeeResponse = employee.toObject();
        delete employeeResponse.password;
        
        res.status(201).json({
            ...employeeResponse,
            emailSent: emailSent,
            temporaryPassword: emailSent ? undefined : temporaryPassword // Inclure le mot de passe seulement si l'email n'a pas été envoyé
        });
        
    } catch (err) {
        console.error('Error creating employee:', err);
        res.status(500).json({ message: err.message });
    }
});

// Récupérer tous les employés d'un restaurateur
router.get('/', auth, async (req, res) => {
    try {
        if (req.user.role !== 'restaurateur') {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        const employees = await User.find({
            employer: req.user._id,
            role: 'employee'
        })
        .populate('restaurant', 'name')
        .select('-password')
        .sort({ createdAt: -1 });
        
        res.json(employees);
        
    } catch (err) {
        console.error('Error getting employees:', err);
        res.status(500).json({ message: err.message });
    }
});

// Mettre à jour un employé
router.put('/:id', auth, async (req, res) => {
    try {
        if (req.user.role !== 'restaurateur') {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        const { name, email, phone, position, hourlyRate, isActive } = req.body;
        
        const employee = await User.findOne({
            _id: req.params.id,
            employer: req.user._id,
            role: 'employee'
        });
        
        if (!employee) {
            return res.status(404).json({ message: 'Employé non trouvé' });
        }
        
        // Mettre à jour les champs
        if (name) employee.name = name;
        if (email) employee.email = email;
        if (phone) employee.phone = phone;
        if (position) employee.position = position;
        if (hourlyRate) employee.hourlyRate = hourlyRate;
        if (typeof isActive === 'boolean') employee.isActive = isActive;
        
        await employee.save();
        
        const employeeResponse = employee.toObject();
        delete employeeResponse.password;
        
        res.json(employeeResponse);
        
    } catch (err) {
        console.error('Error updating employee:', err);
        res.status(500).json({ message: err.message });
    }
});

// Supprimer un employé (désactiver)
router.delete('/:id', auth, async (req, res) => {
    try {
        if (req.user.role !== 'restaurateur') {
            return res.status(403).json({ message: 'Accès non autorisé' });
        }
        
        const employee = await User.findOne({
            _id: req.params.id,
            employer: req.user._id,
            role: 'employee'
        });
        
        if (!employee) {
            return res.status(404).json({ message: 'Employé non trouvé' });
        }
        
        employee.isActive = false;
        await employee.save();
        
        res.json({ message: 'Employé désactivé avec succès' });
        
    } catch (err) {
        console.error('Error deleting employee:', err);
        res.status(500).json({ message: err.message });
    }
});

module.exports = router; 