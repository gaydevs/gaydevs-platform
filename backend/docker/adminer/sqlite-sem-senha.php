<?php

// Plugin do Adminer só para desenvolvimento: o Adminer recusa SQLite sem senha, e o arquivo
// local não tem uma. Os demais drivers (MySQL) seguem exigindo usuário e senha.
class GaydevsSqliteSemSenha extends Adminer\Plugin
{
    public function login($login, $password)
    {
        return Adminer\DRIVER === 'sqlite' ? true : null;
    }
}

return new GaydevsSqliteSemSenha();
