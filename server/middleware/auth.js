const jwt = require('jsonwebtoken');
const User = require('../models/User');

const auth = async (req, res, next) => {
  try {
    // Récupérer le token du header Authorization
    const token = req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({ message: 'Token manquant' });
    }

    // Vérifier le token
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    
    // Trouver l'utilisateur
    const user = await User.findById(decoded.id);
    
    if (!user) {
      throw new Error('Utilisateur non trouvé');
    }

    // Ajouter l'utilisateur à la requête
    req.user = user;
    req.token = token;
    
    console.log('Auth middleware - User set:', { id: user._id, nom: user.nom, prenom: user.prenom });
    
    next();
  } catch (err) {
    console.error('Auth error:', err);
    res.status(401).json({ message: 'Non autorisé', error: err.message });
  }
};

module.exports = auth; 